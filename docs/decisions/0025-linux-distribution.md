# ADR-0025：Linux 分发——.deb + AppImage 双格式，GitHub Releases 渠道，大陆网络离线打包链路

日期：2026-08-26 · 状态：已接受（基于当日 Ubuntu 26.04 x86_64 实机全链路实测；CI 打包 job 待 GitHub 解封后接入）

## 背景

Linux 是 GHPaths 的第三平台（报告 §7.1 矩阵；Mac 为主力，分发走 ADR-0007）。Linux 分发的先天差异：无 Gatekeeper/公证等价物，**没有签名与"仍要打开"仪式问题**，安装体验天然零摩擦；需要决策的只剩格式与构建链路。2026-08-26 在 Ubuntu 26.04 LTS x86_64（TONY007）实机完成开发、打包、安装、运行全链路验证。

## 决策

1. **双格式：.deb + AppImage**（对齐 AdvantageScope 主流做法）；rpm/flatpak/snap/pacman 全家桶不跟（引导文档既定，维护成本不成比例）。
   - .deb：`apt install` 即用，图标/菜单项自动注册——面向 Ubuntu/Debian 队机，实测 `apt install` 后 `/usr/bin/ghpaths-console` 直接跑通（Xvfb 截图取证）。
   - AppImage：chmod +x 双击即用、自包含依赖库（118MB vs deb 49MB），面向非 deb 系或无 root 场景——实测窗口正常渲染。
2. **分发渠道：GitHub Releases**，与 Mac 同一 release 页（ADR-0007 的 release 模板追加 Linux 产物与安装说明）。
3. **架构策略：x86_64 为主**（队里 Linux 演控机均为 x86_64；交给 CI `ubuntu-latest` 出包）。arm64 可选后补（Apple Silicon UTM 场景另行评估，不阻塞）。
4. **构建配置：`bundle.targets = ["dmg","app","deb","appimage"]`**——Tauri 按当前 OS 过滤 targets，实测 Linux 构建对 dmg/app 静默跳过零报错（Mac 侧为同一过滤代码路径，对称安全；Mac 发布构建时回归确认一次即可）。
5. **大陆/断网环境的 AppImage 离线打包链路（实测可用）**：Tauri 的 appimage 打包需从 GitHub 下载 5+ 个工具（linuxdeploy、AppRun、plugin-gtk/gstreamer/appimage、type2-runtime），大陆网络反复 Connection reset。离线链路：① 有代理的机器下载全部材料；② 前四类放 `~/.cache/tauri/`（tauri 缓存命中实测有效）；③ 从 plugin-appimage 解出 `appimagetool`，用 `appimagetool <AppDir> <out> --runtime-file <本地runtime>` 直出（绕过其运行时下载）。**海外 CI runner 不受影响**，此链路是本地打包/紧急出包的备胎，完整材料清单见 `docs/linux/setup.md` §7。
6. **AppImage 运行时注意**：需 libfuse2（Ubuntu 24.04+ 默认不装）；无 fuse 环境（容器/部分 SSH 会话）用 `APPIMAGE_EXTRACT_AND_RUN=1` 运行，extract-and-run 模式下 X 客户端名显示为 `AppRun`（自动化检测勿按 `ghpaths` 匹配——实测踩坑）。
7. **AppStream 元数据已补**（2026-08-27）：`src-tauri/org.ghfrc.ghpaths.appdata.xml` 经 `bundle.linux.deb.files` /
   `appimage.files` 注入 `usr/share/metainfo`（files 方向语义实测：**包内路径 → 源文件（相对 src-tauri）**，重打包
   + tar 检查 + 重装落盘三重验证）。**AppStream 合规要点（实测踩坑）**：组件 ID 必须 rDNS 且段内不得有连字符
   （`org.ghfrc.ghpaths`，`gh-frc` 会被 appstreamcli 警告拒绝）；`<developer id>` 替代弃用的 `<developer_name>`；
   桌面文件名 GHPaths.desktop 与组件 ID 不一致无碍——用 `<launchable type="desktop-id">` 关联。
   **appstreamcli 校验不过时 appimagetool 会直接拒绝出包**，改 appdata 后必须过 `appstreamcli validate` 再打包。
   发布时记得随版本更新 `<releases>` 段。

## 后果

- 发版 checklist（ADR-0007 release 模板）追加：`GHPaths_<ver>_amd64.deb` + `GHPaths_<ver>_amd64.AppImage` 两产物 + Linux 安装三行说明（deb 安装命令 / AppImage chmod+x / libfuse2 提示）。
- `ci-ubuntu.yml` 当前只做检查（install/typecheck/build/probe）；**打包 job（tauri build 出 deb+appimage、产物上传 artifact）待 GitHub 解封推送后接入**。
- 应用内更新（ADR-0007 后续项）：Linux 侧后续与 Mac 同步接 Tauri updater（AppImage 自更新有官方支持；deb 侧引导手动升级）。
- 无头/远程验证配方沉淀 `docs/linux/setup.md` §3（Xvfb + dbus-run-session + `GDK_BACKEND=x11` + `WEBKIT_DISABLE_DMABUF_RENDERER=1`；GTK 默认抢物理 Wayland 会话是无头验证看不到窗口的根因，实测结论）。
