# Linux（Ubuntu）环境搭建与平台差异

> Linux 平台会话维护（2026-08-26 起）。定位：GHPaths 是**同一代码库的 Ubuntu 平台支持**，不是产品分叉——
> Mac 是演控主力机（报告 §7.1 矩阵），Linux 给队里用 Ubuntu 的成员 / 廉价备用机提供演控台与开发环境。
> 配套 CI：`.github/workflows/ci-ubuntu.yml`（Windows 会话另有 ci-windows.yml，互不改对方文件）；
> 分发决策见 ADR-0025。

## 已验证矩阵（2026-08-26，Ubuntu 26.04 LTS · x86_64 · 4 核 7G · eMMC）

| 项目 | 状态 |
| --- | --- |
| npm install / typecheck / console build / regression 单元部分 | ✓ 实测通过 |
| sim + probe 回路（演出驱动 8 项；beta 与 v1.12 批次 3 两轮） | ✓ 实测通过 |
| `tauri:dev` GUI（Xvfb 无头配方 §3.2） | ✓ 实测通过（窗口渲染 + 前端自启 sidecar） |
| **Wayland 原生会话**（真实 GNOME，无任何环境变量） | ✓ 2026-08-27 实测：窗口经 AT-SPI 确认、45s 零崩溃；真桌面开箱即用，`WEBKIT_*` 标志仅 Xvfb 需要 |
| `.deb` 打包 → `apt install` → 实跑截图 | ✓ 实测通过 |
| `.appimage` 打包（离线链路 §7）→ 实跑截图 | ✓ 实测通过 |
| setup-aliases-linux.sh add/remove/status/persist/unpersist | ✓ 实测通过（persist 含 WiFi 闪断风险提示） |
| avahi mDNS 双向（Mac↔Ubuntu，roboRIO 同机制） | ✓ 实测通过（nss-mdns + avahi-daemon 开箱即用） |
| CI（ci-ubuntu.yml 首跑） | 待 GitHub 解封推送后 |
| Wayland 原生会话 GUI 实测 | 待做（无头验证须 x11，见 §3.2 发现） |

## 1. Node（必须 ≥23.6）

仓库 `engines` 要求 Node ≥23.6（`npm run sim` 直接运行 .ts，依赖默认开启的 type stripping）。
**Ubuntu 26.04 apt 源的 nodejs 是 22.x，不满足要求**，别用 apt 装 Node。任选其一：

```bash
# 方式 A：官方 tarball 装到 ~/.local（免 sudo、不动系统、随用随删；本会话实测所用）
V=v24.11.1   # 24 LTS，与 CI 一致
curl -fsSLO "https://nodejs.org/dist/$V/node-$V-linux-x64.tar.xz"
mkdir -p ~/.local && tar -xJf node-$V-linux-x64.tar.xz -C ~/.local
mv ~/.local/node-$V-linux-x64 ~/.local/node24 && rm node-$V-linux-x64.tar.xz
export PATH="$HOME/.local/node24/bin:$PATH"   # 写进 ~/.profile 持久化
```

方式 B：nvm / NodeSource 均可，版本 ≥23.6 就行。国内网络可改用 npmmirror 的
`https://npmmirror.com/mirrors/node/` 下载；npm 源慢时 `npm config set registry https://registry.npmmirror.com`。

**apt 源提示**：`archive.ubuntu.com` 在大陆线路经常停滞（本会话实测 30 秒零字节）；
装机时建议直接换 `https://mirrors.aliyun.com/ubuntu/`（本机已切，原配置备份在
`/etc/apt/sources.list.d/ubuntu.sources.bak-20260826`）。Node 装完后 crates 走 rsproxy（§3）。

## 2. 无 GUI 开发（sim 回路）

全部 headless 可用，与 macOS 完全一致：`npm install` → `npm run typecheck` / `sim` / `ds` / `probe` / `build`。
回路走 `127.0.0.1` + 端口区分（show-protocol `simTopology`：NT4 158xx、DS 15xxx），
**不需要 IP 别名、不需要显示器**，SSH 到无头机器上开发即可。CI 的 probe 步骤即此原理。

## 3. Tauri 桌面壳（演控台 GUI 开发 / 打包）

### 3.1 工具链安装

- **Rust**：`rustup`，配 rsproxy 镜像（`~/.cargo/config.toml` 写 `sparse+https://rsproxy.cn/index/`；
  rustup 装 stable minimal profile 实测约 3 分钟）。
- **系统依赖**（Tauri v2 官方清单，Ubuntu 24.04 / 26.04 同名）：

```bash
sudo apt install -y libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

- 无头验证另装：`xvfb x11-apps imagemagick`（截图/窗口树）；`avahi-utils`（mDNS 排障）。
- 只装 .deb 运行、不开发的话，装运行时库即可：`libwebkit2gtk-4.1-0 libayatana-appindicator3-1 librsvg2-common`。

### 3.2 无头/SSH 环境跑 GUI 的实测配方（重要发现）

```bash
export DISPLAY=:99 GDK_BACKEND=x11
export WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 LIBGL_ALWAYS_SOFTWARE=1
export LANG=C.UTF-8 LC_ALL=C.UTF-8
Xvfb :99 -screen 0 1440x900x24 &
dbus-run-session -- <命令>        # npm run tauri:dev / 打包产物实跑均适用
```

实测结论（坑都在这）：
- **GTK 默认抢物理 Wayland 会话**：机器上有真实 GNOME 会话（`/run/user/$UID/wayland-0`）时，即使
  `DISPLAY` 指向 Xvfb，GTK 也优先连 wayland-0——窗口开到物理屏去了，Xvfb 上永远空屏。无头验证必须
  `GDK_BACKEND=x11`。**真实 Wayland 桌面用户不受影响**（2026-08-27 实测：真 GPU 会话下不加任何
  `WEBKIT_*` 标志即正常，45 秒窗口稳定零崩溃；`WEBKIT_DISABLE_DMABUF_RENDERER` 只在 Xvfb 虚拟显示需要）。
- **WebKitGTK 在 Xvfb 需要 `WEBKIT_DISABLE_DMABUF_RENDERER=1`**（无 GPU 的虚拟显示上 DMABUF 渲染器
  不出画面）；`LIBGL_ALWAYS_SOFTWARE=1` 与 compositing 关闭是双保险。
- **裸 SSH 无 D-Bus 会话**：`dbus-run-session` 包一层（portal/gvfs 服务按需拉起，实测 webkit 初始化依赖它）。
- 中文窗口标题在 C locale 下是 `UTF8_STRING→ANSI` 转换失败告警（无害）；`LANG=C.UTF-8` 消掉。
- 验证窗口出现用 `xlsclients` / `xwininfo -root -tree`；截图 `import -window root out.png`。
  注意 **AppImage 以 `APPIMAGE_EXTRACT_AND_RUN=1` 运行时 X 客户端名是 `AppRun`**，别按 `ghpaths` 匹配。

## 4. 演控机 secondary IP 别名

`scripts/setup-aliases-linux.sh`——与 macOS 版 `setup-aliases.sh` 语义对齐（队号 9001~9006 → `10.90.X.5`）：

```bash
sudo ./scripts/setup-aliases-linux.sh add              # 临时别名（ip addr add，重启/bounce 失效，启动自检兜底）
sudo ./scripts/setup-aliases-linux.sh add auto 9001    # 单队号；网卡 auto=默认路由出口
sudo ./scripts/setup-aliases-linux.sh status           # 查看缺哪几个
sudo ./scripts/setup-aliases-linux.sh persist          # NetworkManager 持久化（nmcli 写连接配置，重启仍在）
sudo ./scripts/setup-aliases-linux.sh unpersist        # 撤销持久化
```

`persist` 会 `nmcli con up` 重启连接使地址立即生效——**WiFi 网卡会闪断一两秒**（实测 SSH 能存活，
断连重连即可）；多个 `/24` 别名都会变 on-link 本地子网，与 macOS 行为一致，属预期。

## 5. 平台差异速查（相对 macOS）

- **没有「本地网络」权限弹窗**——macOS 15+ 的 TCC 本地网络授权在 Linux 不存在，省事。
- **防火墙**：ufw 默认放行出站。演控台/DS 全部是出站（UDP 1110/1150 → 机器人、TCP 1740/5810 → NT4），
  默认配置无需动；只有本机当服务端接收（如给别的机器共享 sim）才需 `sudo ufw allow`。
  multi-DS 控制 API 固定仅 localhost:5899（ADR-0002），不对外，无需放行。
- **mDNS**：`avahi-daemon` + `libnss-mdns` Ubuntu 桌面版默认已有，`roboRIO-XXXX-FRC.local` 直接可解析
  （本会话双向实测：`getent hosts <host>.local` / `ping *.local` 均通，无需任何配置）。
- **架构**：队里的 Linux 机多为 x86_64；Apple Silicon 上的 UTM Ubuntu 是 arm64——
  跨架构包交给 CI 矩阵出（ADR-0025 决策 3）。

## 6. CI（ci-ubuntu.yml）

- 触发：push 到 `beta`/`stable` + 全部 PR（concurrency 去重，超时 20 分钟）。
- 步骤：`npm ci` → `npm run typecheck` → `npm run build` → headless sim + `npm run probe`。
- Node 钉 24（LTS）。待 `regression` 登陆 beta 后可改为 `npm run regression -- --no-robot --no-gui`
  一键覆盖（beta 尚无该脚本，先不引用）。
- **打包 job 已接入**（2026-08-27，ADR-0025）：`package` job 仅在 push beta/stable 与手动触发时跑
  （PR 只做检查省 runner 时间）——rust 工具链 + 缓存、Tauri 系统依赖、`npm run tauri:build` 出
  deb+AppImage 并上传 artifact。海外 runner 下载 linuxdeploy 等无障碍，无需离线链路；
  workflow 语法已过 YAML 校验，**首跑验证待 GitHub 解封**。

## 7. 打包实战（.deb + AppImage）

```bash
npm run tauri:build          # 产物在 apps/console/src-tauri/target/release/bundle/
```

- **.deb**：海外网络一次成型；`sudo apt install ./GHPaths_0.1.0_amd64.deb` 实测即装即用。
- **AppImage**：Tauri 需从 GitHub 下载 linuxdeploy / AppRun / plugin-{gtk,gstreamer,appimage} / type2-runtime，
  **大陆网络会 Connection reset**。离线备胎链路（实测可用）：
  1. 有代理的机器下载上述材料（URL 见 tauri 构建日志 `Downloading` 行）；
  2. linuxdeploy、AppRun、两个 plugin 脚本、plugin-appimage 放 `~/.cache/tauri/`（tauri 缓存按文件名命中）；
  3. `deb` 解出 AppDir 后，从 plugin-appimage 解出 `appimagetool`，直出：
     `appimagetool <AppDir> <out>.AppImage --runtime-file <runtime-x86_64>`（AppRun-x86_64 需在 AppDir 或 PATH）。
- **AppImage 运行**：需 libfuse2（Ubuntu 24.04+ 默认无，`sudo apt install libfuse2`）；
  无 fuse 环境用 `APPIMAGE_EXTRACT_AND_RUN=1`。
- **AppStream 元数据**：`src-tauri/org.ghfrc.ghpaths.appdata.xml` 已随包进 `usr/share/metainfo`（经
  `bundle.linux.deb.files` 注入；**files 方向 = 包内路径 → 源文件（相对 src-tauri），已重打包+落盘实测**）。
  合规坑：ID 须 rDNS 且段内无连字符、`<developer id>` 新标签、`<launchable>` 关联桌面文件；**appstreamcli
  校验不过则 appimagetool 拒出包**——改完 appdata 先本地 `appstreamcli validate` 再打包（详见 ADR-0025 决策 7）。
- 首次 release 构建约 20 分钟（4 核 eMMC）；`codegen-units=1` 是 Cargo.toml 既定发布配置。
- **Linux 性能基线（备机候选数据点）**：见 `engineering-log` 2026.8.27——4 核 eMMC 廉价机实测数字
  （对照 Mac 基线：10 场 61fps/67MB 无泄漏）。
