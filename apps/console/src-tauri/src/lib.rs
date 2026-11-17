use tauri::{AppHandle, Manager};
use std::collections::HashMap;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

/// sidecar 后端（sim / multi-DS）的进程管理。
///
/// 形态（ADR-0007 v2 决策 6）：Node 运行时 + esbuild 单体脚本经 externalBin 收进 .app，
/// bundle 签名整体覆盖（子进程不单独触发 Gatekeeper）。
/// 运行时布局：与主程序同目录（prod=Contents/MacOS，dev=target/{debug,release}），
/// Tauri 打包时去掉 target triple 后缀（产物名见 SIDEKICKS 表）。
///
/// 停止语义（审查修正）：TERM → 有界等待（≤1.5s，让 multi-DS 走优雅关停：
/// 全部 disable 后退出）→ 超时 SIGKILL 兜底 → wait() 收尸（不留僵尸）。
struct ManagedProcess {
    child: Child,
    started: Instant,
}

/// sidecar 名 → 打包后的（去 triple 后缀的）脚本文件名
const SIDEKICKS: &[(&str, &str)] = &[
    ("sim", "ghpaths-sim.cjs"),
    ("multids", "ghpaths-multids.cjs"),
];

type ProcMap = std::sync::Mutex<HashMap<String, ManagedProcess>>;

/// 锁获取（中毒恢复：锁内代码无 panic 路径,中毒只意味着前任持有者异常退出——
/// 恢复数据继续,不 panic 带崩主线程）
fn lock_map(map: &std::sync::Mutex<HashMap<String, ManagedProcess>>) -> std::sync::MutexGuard<'_, HashMap<String, ManagedProcess>> {
    match map.lock() {
        Ok(g) => g,
        Err(poisoned) => poisoned.into_inner(),
    }
}

fn binaries_dir() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    Ok(exe.parent().ok_or("无父目录")?.to_path_buf())
}

fn spawn_backend(app: &AppHandle, which: &str) -> Result<(), String> {
    let procs = app.state::<ProcMap>();
    let (_, bundle_name) = SIDEKICKS
        .iter()
        .find(|(k, _)| *k == which)
        .ok_or_else(|| format!("未知后端 {which}"))?;

    let dir = binaries_dir()?;
    let node = dir.join("node");
    // sidecar 脚本解析:dev=与可执行同目录(平铺的 target/{debug,release});
    // 发版包在 Contents/Resources/——2026-09-27 挪出 MacOS/(MacOS/ 里的非 Mach-O
    // 会被 codesign --deep 写 xattr 签名,updater 纯文件解包丢 xattr 后严格校验必挂;
    // Resources/ 里只是哈希密封资源,sidecar 由 bundled node 解释执行不靠所在目录)
    let script = [dir.join(bundle_name), dir.join("../Resources").join(bundle_name)]
        .into_iter()
        .find(|p| p.exists())
        .ok_or_else(|| format!("未找到 sidecar 脚本 {}（先跑 scripts/prepare-sidecars.mjs）", bundle_name))?;
    if !node.exists() {
        return Err(format!(
            "未找到 sidecar 运行时 {}（先跑 scripts/prepare-sidecars.mjs）",
            node.display()
        ));
    }

    // 日志重定向到临时目录（GUI 进程无终端）
    let log_dir = std::env::temp_dir().join("ghpaths");
    let _ = std::fs::create_dir_all(&log_dir);
    let log_file = std::fs::File::create(log_dir.join(format!("{which}.log")))
        .map_err(|e| format!("日志文件创建失败: {e}"))?;
    let log_err = log_file
        .try_clone()
        .map_err(|e| format!("日志文件复制失败: {e}"))?;

    let mut map = lock_map(&procs);
    // 幂等：已在运行 → Ok（前端首启自启的 StrictMode 双调用与手快双击都不再报错）
    if let Some(p) = map.get_mut(which) {
        if matches!(p.child.try_wait(), Ok(None)) {
            return Ok(());
        }
    }
    // 单次持锁完成 检查→spawn→insert（防并发同名双 spawn 竞态）
    let child = Command::new(&node)
        .arg(&script)
        .current_dir(&dir)
        .stdout(Stdio::from(log_file))
        .stderr(Stdio::from(log_err))
        .spawn()
        .map_err(|e| format!("启动 {which} 失败: {e}"))?;
    map.insert(
        which.to_string(),
        ManagedProcess { child, started: Instant::now() },
    );
    Ok(())
}

/// 优雅停止：TERM → ≤1.5s 等退出 → KILL 兜底 → wait() 收尸。幂等：不在运行 → Ok。
fn stop_backend(app: &AppHandle, which: &str) -> Result<(), String> {
    let procs = app.state::<ProcMap>();
    let mut map = lock_map(&procs);
    let Some(mut p) = map.remove(which) else {
        return Ok(()); // 幂等：未在运行不报错
    };
    if matches!(p.child.try_wait(), Ok(Some(_))) {
        return Ok(()); // 已自行退出
    }
    terminate_gracefully(&mut p.child);
    Ok(())
}

fn terminate_gracefully(child: &mut Child) {
    // SIGTERM（multi-DS 注册了 TERM handler → 先 disable 全部再退出）
    let pid = child.id() as i32;
    unsafe {
        kill(pid, SIGTERM);
    }
    // 有界等待退出（multi-DS 关停只需发几个 UDP 包，亚秒级）
    let deadline = Instant::now() + Duration::from_millis(1500);
    while Instant::now() < deadline {
        match child.try_wait() {
            Ok(Some(_)) => return, // 已退出（try_wait 完成收割，无僵尸）
            Ok(None) => thread::sleep(Duration::from_millis(50)),
            Err(_) => return,
        }
    }
    // 超时兜底：SIGKILL + wait 收尸
    let _ = child.kill();
    let _ = child.wait();
}

// 极简 libc 绑定（避免为 kill/signal 两个调用引入 libc crate 依赖）
const SIGTERM: i32 = 15;
const SIGINT: i32 = 2;
extern "C" {
    fn kill(pid: i32, sig: i32) -> i32;
    fn signal(sig: i32, handler: usize) -> i32;
}

/// SIGTERM/SIGINT 优雅退场标志（2026-09-27 E2E 发现:kill 杀壳不走菜单退出路径,
/// RunEvent::Exit 不触发——sidecar 变 PPID=1 孤儿,霸占 5899/15801,下一轮 sidecar
/// EADDRINUSE 而死、新壳反而挂接旧代码后端,即 9-6"僵尸 sim"排障的根因）。
/// handler 内只置原子标志,排空由常驻线程执行(signal handler 不可碰锁/堆分配）。
static SIGNAL_EXIT_SEEN: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
extern "C" fn on_exit_signal(_sig: i32) {
    SIGNAL_EXIT_SEEN.store(true, std::sync::atomic::Ordering::SeqCst);
}

/// 信号→优雅排空 sidecar→exit(0)。幂等:与 RunEvent::Exit 钩子共用 drain 语义,
/// 谁先到谁清;两者都错过时 SIGKILL 兜底在 terminate_gracefully 内。
fn spawn_signal_exit_watcher(app: AppHandle) {
    unsafe {
        signal(SIGTERM, on_exit_signal as usize);
        signal(SIGINT, on_exit_signal as usize);
    }
    thread::spawn(move || loop {
        if SIGNAL_EXIT_SEEN.load(std::sync::atomic::Ordering::SeqCst) {
            let procs = app.state::<ProcMap>();
            let mut map = lock_map(&procs);
            for (_, mut p) in map.drain() {
                terminate_gracefully(&mut p.child);
            }
            std::process::exit(0);
        }
        thread::sleep(Duration::from_millis(200));
    });
}

// ---- 更新通道（§10.13 扩展:stable 稳定 / beta 抢先——对应 stable/beta 分支构建）----
// JS 插件的 check() 不支持运行时换端点——通道选择在 Rust 侧按通道构造 endpoints。
// GH_UPDATER_ENDPOINT_OVERRIDE 环境变量可整体覆盖端点（仅本机私仓链路测试用;发布不设）。
const ENDPOINT_STABLE: &str = "https://github.com/LYT259/ghpaths/releases/latest/download/latest.json";
const ENDPOINT_BETA: &str = "https://github.com/LYT259/ghpaths/releases/download/beta/latest.json";

fn updater_endpoints(channel: &str) -> Result<Vec<tauri::Url>, String> {
    let base = std::env::var("GH_UPDATER_ENDPOINT_OVERRIDE").unwrap_or_else(|_| {
        if channel == "beta" { ENDPOINT_BETA.to_string() } else { ENDPOINT_STABLE.to_string() }
    });
    let url = tauri::Url::parse(&base).map_err(|e| format!("updater 端点 URL 无效: {e}"))?;
    Ok(vec![url])
}

/// 按通道检查更新;None = 已是最新
#[tauri::command]
async fn updater_check_channel(app: AppHandle, channel: String) -> Result<Option<UpdateFound>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app.updater_builder()
        .endpoints(updater_endpoints(&channel)?)
        .map_err(|e| e.to_string())?
        .no_proxy() // 本机 TUN/系统代理会劫持 localhost 与 GitHub 直连——更新链路一律直连
        .build()
        .map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?;
    Ok(update.map(|u| UpdateFound { version: u.version.clone(), notes: u.body.clone() }))
}

#[derive(serde::Serialize)]
struct UpdateFound {
    version: String,
    notes: Option<String>,
}

/// 按通道下载并安装（进度经 `updater://progress` 事件推送;装完由前端 relaunch）
#[tauri::command]
async fn updater_install_channel(app: AppHandle, channel: String) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    use tauri::Emitter;
    let updater = app.updater_builder()
        .endpoints(updater_endpoints(&channel)?)
        .map_err(|e| e.to_string())?
        .no_proxy()
        .build()
        .map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?
        .ok_or("检查时未发现新版本（可能刚被安装）")?;
    let mut downloaded: u64 = 0;
    let mut total: u64 = 0;
    let bytes = update.download(
        &mut |chunk: usize, content_length: Option<u64>| {
            if let Some(t) = content_length { total = t; }
            downloaded += chunk as u64;
            let pct = if total > 0 { Some((downloaded * 100 / total) as u8) } else { None };
            let _ = app.emit("updater://progress", pct);
        },
        || {},
    ).await.map_err(|e| e.to_string())?;
    update.install(bytes).map_err(|e| e.to_string())?;
    Ok(())
}

/// 读进程环境变量（前端无 process.env;测试钩子 GH_UPDATER_* 用）
#[tauri::command]
fn env_flag(name: String) -> Option<String> {
    std::env::var(name).ok()
}

#[tauri::command]
fn backend_start(app: AppHandle, which: String) -> Result<(), String> {
    spawn_backend(&app, &which)
}

#[tauri::command]
fn backend_stop(app: AppHandle, which: String) -> Result<(), String> {
    stop_backend(&app, &which)
}

#[tauri::command]
fn backend_status(app: AppHandle) -> Result<Vec<BackendStatus>, String> {
    let procs = app.state::<ProcMap>();
    let mut map = lock_map(&procs);
    // 回收已自行退出的子进程（retain + try_wait 完成收割，无僵尸）
    map.retain(|_k, p| matches!(p.child.try_wait(), Ok(None)));
    Ok(SIDEKICKS
        .iter()
        .map(|(key, _)| BackendStatus {
            which: key.to_string(),
            running: map.contains_key(*key),
            uptime_secs: map
                .get(*key)
                .map(|p| p.started.elapsed().as_secs())
                .unwrap_or(0),
        })
        .collect())
}

#[derive(serde::Serialize)]
struct BackendStatus {
    which: String,
    running: bool,
    uptime_secs: u64,
}

/// GHPaths 演控台 Tauri 壳。
/// 首个里程碑（ADR-0007 v2）：窗口壳 + ad-hoc 签名 + 本地网络权限声明。
/// 本里程碑：sidecar 进程管理（sim / multi-DS 收进 .app,双击全搞定）;updater 属后续。
/// Dock 图标运行时覆盖（2026-11-17，应用图标三态偏好 iconPref.ts）。
/// 网页侧把 (dark) 传进来,这里只从固定白名单取 bundled 资源名——不接受
/// 调用方路径;固定浅/深由网页侧直接传对应值,'auto' 由网页侧跟随系统
/// 外观每次翻转重推,所以本命令无需感知系统状态。缺文件或非 macOS
/// 主机静默 no-op——bundle 的 Assets.car(AppIcon.icon 浅/深目录)兜底。
fn dock_icon_resource(dark: bool) -> &'static str {
    if dark { "icon-night.png" } else { "icon-day.png" }
}

#[tauri::command]
fn set_dock_icon(app: AppHandle, dark: bool) -> Result<(), String> {
    let name = dock_icon_resource(dark);
    #[cfg(target_os = "macos")]
    {
        let path = app
            .path()
            .resource_dir()
            .map_err(|e| e.to_string())?
            .join("icons")
            .join(name);
        if !path.is_file() {
            return Ok(());
        }
        app.run_on_main_thread(move || apply_dock_icon(&path))
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, name);
    Ok(())
}

/// AppKit 调用必须留在主线程;marker 证明在场并携带 alloc
/// （objc2 0.6 把分配绑在 main-thread marker 上——与 PathBlender 同版实测组合）。
#[cfg(target_os = "macos")]
fn apply_dock_icon(path: &std::path::Path) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSImage};
    use objc2_foundation::NSString;
    let Some(mtm) = MainThreadMarker::new() else {
        return;
    };
    let ns_path = NSString::from_str(&path.to_string_lossy());
    let allocated = mtm.alloc::<NSImage>();
    let image = NSImage::initWithContentsOfFile(allocated, &ns_path);
    if let Some(image) = image {
        unsafe {
            NSApplication::sharedApplication(mtm).setApplicationIconImage(Some(&image));
        }
    }
}

pub fn run() {
    let app = tauri::Builder::default()
        .on_menu_event(|app, event| {
            match event.id().as_ref() {
                // 菜单「检查更新…」→ 通知前端走 updater 手动检查（§10.13 补:菜单入口）
                "check-update" => {
                    let _ = tauri::Emitter::emit(app, "menu:check-update", ());
                }
                // 偏好设置(应用菜单,与检查更新同组)
                "preferences" => {
                    let _ = tauri::Emitter::emit(app, "menu:preferences", ());
                }
                // 文件菜单:全部通知前端执行(导入导出/连接机器)
                "file-new" | "file-open" | "file-save-bundle"
                | "file-import-json" | "file-export-json" | "file-export-choreo"
                | "file-export-pp" | "file-export-ghost"
                | "file-import-replay" | "file-import-field"
                | "file-connect" | "file-disconnect" => {
                    let _ = tauri::Emitter::emit(app, "menu:file", event.id().as_ref());
                }
                // 帮助菜单 → 前端 window.open（公开仓库 README / Issues）
                "help-docs" => {
                    let _ = tauri::Emitter::emit(
                        app,
                        "menu:open-url",
                        "https://github.com/LYT259/ghpaths#ghpaths",
                    );
                }
                "help-issues" => {
                    let _ = tauri::Emitter::emit(
                        app,
                        "menu:open-url",
                        "https://github.com/LYT259/ghpaths/issues",
                    );
                }
                _ => {}
            }
        })
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            // macOS 原生菜单（2026-09-06 用户指令:导入导出/偏好设置/连接机器全部收进原生菜单栏）。
            // App 菜单:关于/检查更新…/偏好设置…/服务/隐藏/退出;
            // 文件菜单:新建/打开工程/存配置包/导入导出路径/导入回放/导入场地/连接机器;
            // 编辑菜单:系统剪贴板;窗口菜单;帮助菜单。
            use tauri::menu::{AboutMetadata, MenuBuilder, MenuItem, SubmenuBuilder};
            let check_update = MenuItem::with_id(app, "check-update", "检查更新…", true, None::<&str>)?;
            let preferences = MenuItem::with_id(app, "preferences", "偏好设置…", true, Some("CmdOrCtrl+,"))?;
            let app_menu = SubmenuBuilder::new(app, "GHPaths")
                .about(Some(AboutMetadata {
                    version: Some(app.package_info().version.to_string()),
                    copyright: Some("© 2026 LYT259 · Apache-2.0 · 第三方声明见仓库 NOTICE.md".into()),
                    ..Default::default()
                }))
                .item(&check_update)
                .item(&preferences)
                .separator()
                .services()
                .separator()
                .hide()
                .hide_others()
                .show_all()
                .separator()
                .quit()
                .build()?;
            let file_new = MenuItem::with_id(app, "file-new", "新建工程", true, Some("CmdOrCtrl+N"))?;
            let file_open = MenuItem::with_id(app, "file-open", "打开工程…", true, Some("CmdOrCtrl+O"))?;
            let file_save_bundle = MenuItem::with_id(app, "file-save-bundle", "存配置包", true, Some("CmdOrCtrl+S"))?;
            let file_import_json = MenuItem::with_id(app, "file-import-json", "导入路径 JSON…", true, None::<&str>)?;
            let file_export_json = MenuItem::with_id(app, "file-export-json", "导出路径 JSON", true, None::<&str>)?;
            let file_export_choreo = MenuItem::with_id(app, "file-export-choreo", "导出 Choreo (.traj)", true, None::<&str>)?;
            let file_export_pp = MenuItem::with_id(app, "file-export-pp", "导出 PathPlanner (.path)", true, None::<&str>)?;
            let file_export_ghost = MenuItem::with_id(app, "file-export-ghost", "导出 GhostAuto", true, None::<&str>)?;
            let file_import_replay = MenuItem::with_id(app, "file-import-replay", "导入回放文件…", true, None::<&str>)?;
            let file_import_field = MenuItem::with_id(app, "file-import-field", "导入场地…", true, None::<&str>)?;
            let file_connect = MenuItem::with_id(app, "file-connect", "连接机器…", true, Some("CmdOrCtrl+K"))?;
            let file_disconnect = MenuItem::with_id(app, "file-disconnect", "断开全部机器", true, None::<&str>)?;
            let file_menu = SubmenuBuilder::new(app, "文件")
                .item(&file_new)
                .item(&file_open)
                .separator()
                .item(&file_save_bundle)
                .separator()
                .item(&file_import_json)
                .item(&file_export_json)
                .item(&file_export_choreo)
                .item(&file_export_pp)
                .item(&file_export_ghost)
                .separator()
                .item(&file_import_replay)
                .item(&file_import_field)
                .separator()
                .item(&file_connect)
                .item(&file_disconnect)
                .build()?;
            let edit_menu = SubmenuBuilder::new(app, "编辑")
                .undo()
                .redo()
                .separator()
                .cut()
                .copy()
                .paste()
                .select_all()
                .build()?;
            let window_menu = SubmenuBuilder::new(app, "窗口")
                .minimize()
                .separator()
                .close_window()
                .build()?;
            let help_docs = MenuItem::with_id(app, "help-docs", "GHPaths 文档", true, None::<&str>)?;
            let help_issues = MenuItem::with_id(app, "help-issues", "报告问题 / 反馈", true, None::<&str>)?;
            let help_menu = SubmenuBuilder::new(app, "帮助")
                .item(&help_docs)
                .item(&help_issues)
                .build()?;
            let menu = MenuBuilder::new(app)
                .items(&[&app_menu, &file_menu, &edit_menu, &window_menu, &help_menu])
                .build()?;
            app.set_menu(menu)?;
            // SIGTERM/SIGINT 优雅退场(杀壳场景 sidecar 不随退——见 spawn_signal_exit_watcher 注释)
            spawn_signal_exit_watcher(app.handle().clone());
            Ok(())
        })
        .manage(ProcMap::new(HashMap::new()))
        .invoke_handler(tauri::generate_handler![
            backend_start,            backend_stop,
            backend_status,
            updater_check_channel,
            updater_install_channel,
            env_flag,
            set_dock_icon
        ])
        .build(tauri::generate_context!())
        .expect("GHPaths 演控台启动失败");
    app.run(|app_handle, event| {
        // RunEvent::Exit 是应用退出的保证钩子（窗口 Destroyed 在 AppleScript/系统退出
        // 路径上不触发——实测曾留孤儿）;在此优雅停掉全部子进程。
        if let tauri::RunEvent::Exit = event {
            let procs = app_handle.state::<ProcMap>();
            let mut map = lock_map(&procs);
            for (_, mut p) in map.drain() {
                terminate_gracefully(&mut p.child);
            }
        }
    });
}

// ---- 单元测试:更新通道端点构造（2026-09-06 边界复查补）----
// env 是进程级全局,Rust 测试默认多线程并行——用互斥锁把动 env 的用例串行化。
#[cfg(test)]
mod tests {
    use super::updater_endpoints;

    static ENV_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

    #[test]
    fn channel_selects_endpoint() {
        let _g = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        std::env::remove_var("GH_UPDATER_ENDPOINT_OVERRIDE");
        let stable = updater_endpoints("stable").expect("stable 端点").remove(0).to_string();
        let beta = updater_endpoints("beta").expect("beta 端点").remove(0).to_string();
        assert_eq!(stable, "https://github.com/LYT259/ghpaths/releases/latest/download/latest.json");
        assert_eq!(beta, "https://github.com/LYT259/ghpaths/releases/download/beta/latest.json");
        // 未知通道字符串（前端类型约束外的值）兜底落 stable,不 panic
        let unknown = updater_endpoints("garbage").expect("未知通道兜底").remove(0).to_string();
        assert_eq!(unknown, stable);
    }

    #[test]
    fn endpoint_override_wins_for_both_channels() {
        let _g = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        std::env::set_var("GH_UPDATER_ENDPOINT_OVERRIDE", "http://127.0.0.1:8787/latest.json");
        let a = updater_endpoints("stable").unwrap().remove(0).to_string();
        let b = updater_endpoints("beta").unwrap().remove(0).to_string();
        std::env::remove_var("GH_UPDATER_ENDPOINT_OVERRIDE");
        assert_eq!(a, "http://127.0.0.1:8787/latest.json");
        assert_eq!(b, a, "override 生效时不分通道（本机链路实测语义）");
    }

    #[test]
    fn invalid_override_url_is_rejected_not_panicked() {
        let _g = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        for bad in ["not a url", "http://<bad>", ""] {
            std::env::set_var("GH_UPDATER_ENDPOINT_OVERRIDE", bad);
            assert!(updater_endpoints("stable").is_err(), "应拒绝无效端点: {bad:?}");
        }
        std::env::remove_var("GH_UPDATER_ENDPOINT_OVERRIDE");
    }
}
