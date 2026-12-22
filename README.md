# Glastra

**生长于樱花林的 Minecraft 启动器。**

A modern, professional Minecraft launcher built around a cherry-blossom visual language.

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-f4b6c9.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.34.0-bf527a.svg)](https://github.com/onlyryx/Glastra/releases)
[![CI](https://github.com/onlyryx/Glastra/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/onlyryx/Glastra/actions/workflows/ci.yml)
[![Electron](https://img.shields.io/badge/Electron-45-2b2226.svg)](https://www.electronjs.org/)
[![Windows first](https://img.shields.io/badge/platform-Windows%20first-789a68.svg)](#windows-启动说明)

**仓库：[onlyryx/Glastra](https://github.com/onlyryx/Glastra)** · [Issues](https://github.com/onlyryx/Glastra/issues)

[功能](#目前可以做什么) · [界面预览](#界面预览) · [下载与安装](#下载与安装) · [开发](#开发) · [参与贡献](CONTRIBUTING.md) · [更新日志](CHANGELOG.md)

> 当前版本：`0.34.0` · Windows 优先 · [Apache License 2.0](LICENSE)
>
> 状态：支持离线 / Microsoft 账户与 **皮肤刷新**，原版与 **Fabric / NeoForge / Forge** 实例，**Modrinth** 与 **CurseForge** 内容及整合包，服务器快速加入，实例封面与自定义背景；已完成开源准备（CI、贡献指南、行为准则、安全策略与 Issue / PR 模板）。

## 界面预览

| 首页 | 实例 |
| --- | --- |
| ![Glastra 首页](docs/screenshots/home.png) | ![实例页](docs/screenshots/library.png) |
| **发现** | **设置** |
| ![发现页](docs/screenshots/discover.png) | ![设置页](docs/screenshots/settings.png) |

![暗色主题「夜幕林间」](docs/screenshots/dark-home.png)

更多界面（版本列表、服务器、账户、启动弹窗、实例内容与存储明细）见 [`docs/screenshots/`](docs/screenshots/)。

## 下载与安装

- 可在 [GitHub Releases](https://github.com/onlyryx/Glastra/releases) 下载 `Glastra-<版本>-setup-x64.exe`；也可以按下方 [开发](#开发) 自行构建并打包。源码仓库：[onlyryx/Glastra](https://github.com/onlyryx/Glastra)。
- 系统要求：Windows 10 / 11 x64；首次安装版本 / 资源 / Java 时需要网络。
- 当前安装包**未签名**，Windows SmartScreen 可能提示“无法验证发布者”；选择“仍要运行”即可。自 v0.33.0 起支持自动更新（启动检查 / 后台下载 / 重启安装，见 [docs/AUTO-UPDATE.md](docs/AUTO-UPDATE.md)）；签名管线已就绪，仍待可信证书（见 [docs/CODE-SIGNING.md](docs/CODE-SIGNING.md)）。
- 详细说明见 [Windows 启动说明](#windows-启动说明)。

## 目前可以做什么

- 樱粉玻璃视觉系统、自定义无边框窗口、六页导航（首页 / 版本 / 实例 / 发现 / 服务器 / 设置）
- 简体中文与 English 实时切换
- 从 Mojang 官方版本清单读取全部正式版与快照，并缓存离线清单
- 选择任意游戏目录，或一键使用官方 `%APPDATA%\.minecraft`；识别其中已安装版本并直接复用版本、库与资源
- 创建隔离实例：每个实例拥有独立的存档、模组、资源包与配置目录，同时共享版本/库/资源
- 实例页支持创建、启动、打开目录和删除实例
- 实例可选择 **Fabric / NeoForge / Forge** 加载器；Fabric 自动合并 profile，NeoForge/Forge 自动运行官方安装器、合并继承版本并缓存安装结果
- NeoForge 启动无需手动把 universal/patched JAR 加入 classpath，由加载器通过 libraryDirectory 发现
- Forge 安装器生成的本地 `client` JAR 会被加入 classpath，但不会尝试从空 URL 下载
- 实例重命名、复制、导出为 `.glastra.zip`、从归档导入；导出与复制会保留模组/资源包/存档/配置，跳过日志
- Modrinth 整合包（`.mrpack`）：浏览/搜索整合包，选择版本后自动创建独立实例、按索引下载文件、应用 `overrides/` 与 `client-overrides/`，失败时回滚实例
- 动效体系：统一缓动曲线，页面与卡片分层入场、骨架屏加载、弹窗进出场、Toast 滑入滑出、按钮按压与卡片悬停位移；全部遵循“减少动态效果”设置
- 下载源与启动参数：可选自动 / 镜像优先 / 仅官方；镜像使用 BMCLAPI（库、资源、Forge Maven、Fabric Meta、版本元数据与 client jar），失败自动回退官方
- 启动设置：游戏内存（自动或 1–16 GB）、窗口分辨率（预设或自定义），启动时实际生效
- 整合包安装进度：下载包、创建实例、下载文件、应用覆盖四个阶段实时百分比
- 模组更新检查：按 SHA-1 识别 Modrinth 来源，列出可更新模组并支持单个/全部更新；更新失败不会删除旧文件
- 更新检查并发化：4 路并发，48 个模组从约 100 秒缩短到约 27 秒
- 实例编辑：创建后可修改名称、Minecraft 版本与加载器（Fabric/NeoForge/Forge 版本列表）
- 启动失败诊断：识别 Java 版本过旧、内存不足、缺少前置、模组冲突、Mixin 失败、重复模组与显卡驱动问题，并给出处理建议
- 存档管理：列出世界与本地备份，一键备份/恢复/删除；恢复生成新世界名，不覆盖原存档；备份保存在实例之外
- 更新检查覆盖模组、资源包与光影三类内容，并按当前页签只检查该目录（光影页 0 个约 0.3 秒，模组页 48 个约 25 秒）
- 暗色主题「夜幕林间」：反转色板与玻璃面板，设置中一键切换，重启后保持；默认仍为樱色浅色主题
- Microsoft 账户显示真实皮肤头像（按 64 像素网格精确裁切头部与帽子层，兼容 64×32 与 HD 皮肤；加载失败自动回退像素占位图；v0.29.2 修复了此前整张皮肤表缩放 / 偏移错误导致的头像错位）
- 刷新皮肤：账户弹窗中每个 Microsoft 账户旁提供「刷新皮肤」按钮，使用已保存的刷新令牌重新获取 Mojang 档案并更新皮肤 URL，**无需重新登录**；区分「皮肤已更新」「皮肤已是最新」「登录已过期」三种反馈，成功后侧栏与头像立即刷新
- 界面细节打磨（v0.30）：修复暗色主题下分段控件激活项白底白字；发现页来源切换固定于页签行、搜索独立成行、卡片层次增强；设置页「关于」卡片横跨两列；侧栏底部显示「就绪」状态；1080px 宽度下「设置封面」折叠为图标以保留实例标题；暗色实例磁贴降低亮度
- Microsoft 登录开箱即用（v0.31）：应用内置 Glastra 的公共 Azure 客户端 ID（非机密），无需用户自行申请或填写 Client ID；设置页移除「Microsoft 登录」配置卡片，账户弹窗直接提供设备代码登录并附一行隐私说明。开发者 / 分叉可用 `GLASTRA_MS_CLIENT_ID` 环境变量覆盖，旧版 `microsoftClientId` 设置仍兼容
- 启动目标与模组版本修复（v0.32）：首页启动目标改为统一选择器，可在同一菜单切换实例或游戏版本，点击不再跳转到实例页；版本页选中的版本会成为首页启动目标；模组详情只标记真正安装的版本，其他版本可「切换到此版本」并原位替换旧文件；安装已存在依赖的模组只显示一次成功提示
- 自动更新与快速实例（v0.33）：通过 GitHub Releases 自动检查并后台下载更新，设置 →「应用更新」可查看进度并重启安装；从版本页 / 首页直接启动版本会自动创建独立快速实例，不再写入共享 `.minecraft`；代码签名管线支持 PFX 与 Azure Trusted Signing
- 本地导入与迁移（v0.34）：实例页可导入本地 `.mrpack` / CurseForge 整合包 zip（文件选择或直接拖入窗口），预览名称 / 版本 / 加载器 / 文件数后创建独立实例，沿用下载、取消与失败回滚；「迁移内容」可从官方 `.minecraft` 或任意游戏目录复制存档 / 模组 / 资源包 / 光影包 / `options.txt` 到指定实例，源目录只读、同名文件跳过；本地导入的整合包在内容页标记来源，不伪装成可在线更新
- 实例级启动设置与自动备份（v0.34）：编辑实例时可单独覆盖内存、分辨率与 Java 运行时，启动弹窗显示实际生效值并传入 JVM / 游戏参数；默认在启动前和整合包升级前自动备份有变化的存档（每世界保留最近 3 份自动备份，未变化不重复备份），备份列表标记「自动」。同时修复了全局手动指定的 Java 未被启动流程优先采用的问题
- 整合包安装逐文件进度：当前文件名、已完成/总数、已下载/总字节实时显示
- 整合包来源追踪与更新检测：安装时在实例内记录 `.glastra-modpack.json`（随导出/导入保留），内容窗口显示「整合包：名称 v版本」，一键原地升级到最新版
- 安全更新策略：只替换/新增/删除整合包自带文件；被用户修改过的文件会保留，存档与自加模组不受影响；版本或加载器变化时同步更新实例
- 整合包安装/升级可随时取消：取消安装会删除半成品实例并保留已有实例，取消升级会清理临时文件且旧版本保持完好
- 服务器详情：点击服务器卡片查看完整 MOTD、版本与协议号、玩家数、在线玩家样本、延迟曲线（最近 24 次）、最后检查时间；支持一键复制地址与直接加入
- 磁盘占用统计：实例页顶部显示总占用，每张实例卡片显示各自大小（含模组、配置与存档），内容变更后自动失效缓存重算
- 存储明细：点击卡片大小查看按分类拆分（模组/存档/资源包/光影包/配置/日志/其他）的占比条与大小，并可直接打开实例目录
- 清理动作：在存储明细中一键清理实例日志、旧存档备份（默认保留最近 3 份）与未启用资源包，执行前显示可释放体积并二次确认
- CurseForge 接入（走代理）：设置中可配置 CurseForge 代理地址（默认内置免 Key 的 MCIM 镜像），发现页四个页签（模组 / 资源包 / 光影 / 整合包）均可切换 Modrinth / CurseForge；支持搜索、详情、文件列表（按当前实例的 MC 版本与加载器优先排序）与一键安装
- CurseForge 资源包与光影包：按项目类型自动装入 `resourcepacks` / `shaderpacks`，校验 zip 类型与 SHA-1；代理未返回下载地址时自动回退到 Forge CDN 规则地址
- CurseForge 整合包安装：解析 `.zip` 内的 `manifest.json`（Fabric / NeoForge / Forge），批量解析项目与文件元数据、逐文件下载并显示进度、提取 overrides、写入来源追踪；支持取消并清理半成品实例
- CurseForge 整合包更新检测与原地升级：按发布时间比对最新文件，内容窗口提示新版本与 Minecraft 版本变化警告；升级时替换/新增/删除整合包文件、保留被用户修改且被新版本移除的文件、更新 overrides 与追踪记录；网络/代理失败显示「检查更新失败」；升级支持取消且不破坏旧版本
- 整合包更新通道（设置中切换）：**正式版**只选择 Release 版本（CurseForge releaseType 1 / Modrinth `release`），**测试版**包含 Beta 与 Alpha；同时作用于 Modrinth 与 CurseForge 的更新检测、更新目标与默认安装选择；已安装更高通道版本时切回正式版不会提示降级
- 界面升级（更简洁大气）：侧栏加宽至 264px 并使用图标磁贴导航与更大的账户卡；页面标题与主视觉标题放大、增加樱色强调标记；首页主视觉区加高并加入柔光层，实例选择与启动按钮加大；实例/发现/服务器/设置卡片与弹窗统一放大圆角、内边距与文字层级；按钮主色与阴影增强；浅色与暗色主题同步适配
- 实例封面：默认不显示封面横幅，卡片保持干净紧凑；标题右侧有「设置封面」按钮，选择本地 PNG / JPG 后自动压缩为 960px 宽的 JPEG 存入实例目录 `cover.jpg`，此时卡片顶部才展开 144px 封面区（可更换 / 移除）；封面随实例复制、导出与导入一起迁移
- 首页主视觉封面：当前实例设置封面后，首页主视觉区直接以该封面作为大图展示，并在左下角显示实例名；未设置时保留原樱花像素插画
- 自定义背景：设置 → 外观新增「自定义背景」，可选择本地 PNG / JPG 图片（自动压缩至最长 1920px 宽的 JPEG，保存在用户数据目录 `custom-background.jpg`）；背景铺满整个启动器，浅色与暗色主题分别叠加可读性遮罩，支持随时更换或移除
- 细节打磨：实例内容 / 存储明细 / 账户 / 启动弹窗内的小字号整体上调一档，服务器详情信息区与在线玩家标签放大，实例卡片与封面悬停动效更细腻，新增图片选择对话框标题随界面语言本地化
- 延迟历史持久化：服务器延迟采样写入 `server-metrics.json`，重启后曲线仍在；删除服务器时同步清理
- Microsoft 设备代码出现时自动复制到剪贴板，并提供一键复制按钮
- 实例内容管理：读取 Fabric 模组元数据，启用/禁用（`.jar` / `.jar.disabled`）、删除；浏览资源包与光影包，打开对应目录
- 资源包启用/禁用写入实例 `options.txt`；光影选择写入 Iris `config/iris.properties`
- Modrinth 发现页：按实例版本/加载器搜索模组、资源包、光影；项目详情、版本选择、必需依赖解析、SHA-1 校验、原子安装、可选依赖提示
- Microsoft 登录：官方设备代码流、Xbox / Minecraft 认证、加密令牌、自动刷新与账户启动参数；内置已通过 Mojang 审核的公共客户端 ID，无需用户配置
- 服务器列表：添加/编辑/删除、Minecraft Server List Ping、在线人数/延迟/MOTD、快速加入（1.20+ quick play，旧版回退 `--server`/`--port`）
- 创建本地离线档案（3–16 位玩家名，稳定 UUID）
- 自动扫描系统中的 Java；找不到匹配版本时，自动下载 **Eclipse Temurin JRE**
- 原版 Minecraft 首次启动自动安装：客户端 JAR、libraries、natives、资源索引与 5000+ 资源文件
- 下载进度、运行日志、启动/停止游戏、非零退出码错误提示
- 设置持久化、窗口位置记忆、动效开关、Java 手动指定、游戏目录切换与快捷打开

> 当前支持 **原版（Vanilla）、Fabric、NeoForge 与 Forge**；提供 Microsoft 正版登录与真实皮肤头像、CurseForge / Modrinth 内容浏览与安装、整合包安装与更新、实例封面与自定义背景。Microsoft 登录已通过 Mojang 审核。

## 技术栈

| 层 | 选择 | 说明 |
| --- | --- | --- |
| 桌面外壳 | **Electron 45** | Chromium 保证 Windows / macOS 三端视觉一致；Node 主进程适合文件下载与 Java 进程管理 |
| UI | **React 19 + TypeScript + Vite 8** | 组件化、类型安全、构建快 |
| 样式 | **Tailwind CSS 4** + 设计令牌 | 玻璃拟态、樱粉主题与响应式布局 |
| 构建 | **electron-vite 6** | 主进程 / preload / 渲染层分别构建 |
| 打包 | **electron-builder 26** | Windows NSIS，macOS DMG，Linux AppImage/deb |
| 状态 | **Zustand** | 轻量、无样板的状态共享 |
| 校验 | **Zod** | 设置、IPC 入参与版本清单校验 |
| 测试 | **Vitest + Playwright** | 单元测试与 Electron 端到端冒烟测试 |

选择 Electron 而不是 Tauri 的主要原因是：项目的视觉要求高，需要三端渲染一致；Electron 自带的 Chromium 可以避免 WebView 差异。代价是安装包与内存占用更大，后续若需要可以保留主进程业务、替换外壳。

## 开发

前置条件：Node.js `22.12+`（推荐 24/26）与 npm。

```bash
npm install
npm run dev          # 开发模式，热更新
npm run build        # 类型检查 + 生产构建
npm start            # 预览已构建的应用
npm test                 # 单元测试
npm run test:integration # 真实下载/安装/Java 准备（约 600 MB，可重复运行并复用缓存）
npm run test:e2e         # 构建并运行 Electron UI 冒烟测试
npm run test:e2e:launch  # 真实启动 Minecraft（约 30 秒，需要已安装的测试数据）
npm run package:win      # 生成 Windows 安装包（release/）
```

## 发布节奏

每个版本号是一个完整的 Release Train：包含一组相关用户能力、后端与 UI、单元/E2E 测试、真实 smoke test、文档和截图。单个功能完成不会立即打包或更新本机应用；只有整版验收通过后才统一提升版本号、生成安装包并替换本机应用。小版本只用于修复 bug。

## 第三方内容

Modrinth 安装使用官方 API 与 CDN，设置可识别的 User-Agent，并校验 SHA-1 后原子写入实例目录；CurseForge 通过可配置代理（默认内置免 Key 的 MCIM 镜像）访问，同样校验文件类型与 SHA-1。模组、整合包是未经 Glastra 审核的第三方内容；启动器不会静默更新模组，也不会下载未经验证的文件。

> 本仓库的开发环境变量中如果存在 `ELECTRON_RUN_AS_NODE=1`，Electron 会被当作 Node 执行。启动前请清除该变量。

## Windows 启动说明

- 推荐使用桌面 / 开始菜单中的 **Glastra** 快捷方式，或 `%LOCALAPPDATA%\Programs\Glastra\Glastra.exe`。
- 如果直接运行 `release\win-unpacked\Glastra.exe` 时因目录权限（受限工作区、受控文件夹等）无提示退出，请把产物复制到用户目录，或使用安装包 / `scripts/install-local.ps1`。
- 安装包未签名，Windows 首次运行可能提示“无法验证发布者”，选择“运行”即可。代码签名管线已就绪，待提供可信证书后即可签名发布（见 [docs/CODE-SIGNING.md](docs/CODE-SIGNING.md)）。
- 如果从设置了 `ELECTRON_RUN_AS_NODE=1` 的终端启动，先清除该变量，否则 Electron 会按 Node 执行并直接退出。
- `scripts/install-local.ps1` 可将 `release\win-unpacked` 安装到当前用户目录并创建快捷方式。
- 使用官方 `.minecraft` 时，Glastra 会向该目录写入本次启动所需的版本、natives 与缺失资源；存档和 options 不会被修改。若官方启动器或 Lunar Client 正在使用同一目录，请先关闭它们再启动，避免文件锁导致写入失败。

## 数据目录

Electron 用户数据目录默认位于：

- Windows: `%APPDATA%\Glastra`
- macOS: `~/Library/Application Support/Glastra`
- Linux: `~/.config/Glastra`

```
Glastra/
├─ settings.json          # 语言、动效、Java、游戏目录
├─ accounts.json          # 离线档案
├─ instances.json         # 实例列表
├─ custom-background.jpg  # 自定义启动器背景（设置中可选）
├─ instances/<id>/        # 每实例独立的 saves / mods / resourcepacks / config / logs
│  └─ cover.jpg           # 实例封面（在实例卡片上选择；随实例导出/导入）
├─ backups/<id>/          # 存档备份（手动与自动；实例目录之外）
├─ servers.json           # 服务器列表
├─ minecraft/             # 默认游戏目录（可在设置中切换）
│  ├─ versions/<id>/      # 版本 JSON、客户端、natives
│  ├─ libraries/          # Maven 库文件
│  ├─ assets/             # 资源索引与 objects
│  └─ logs/               # 游戏日志（也位于 Glastra/logs）
├─ runtime/               # Glastra 托管的 Temurin JRE
├─ cache/                 # Mojang 版本清单缓存
└─ logs/                  # 主进程日志
```

在 **设置 → 游戏目录** 中可以切换目录，或直接使用官方启动器的 `%APPDATA%\.minecraft`。切换后 Glastra 读取该目录中的 versions / libraries / assets，并识别已安装版本；存档与设置文件不会被修改。

实例启动时，版本与资源仍来自当前游戏目录，而 `--gameDir` 指向 `instances/<id>`，因此存档、模组、资源包与配置互不混用。

服务器页通过 Minecraft Server List Ping 获取状态；快速加入会使用当前实例（没有实例时使用首页选中的版本），并追加 `--server` / `--port`。

## 架构与设计文档

- [架构说明](docs/ARCHITECTURE.md)
- [视觉系统](docs/DESIGN.md)
- [路线图](docs/ROADMAP.md)
- [Microsoft 登录接入](docs/MICROSOFT-LOGIN.md)
- [本地导入、迁移与实例设置](docs/IMPORT-AND-BACKUP.md)

## 安全与合规

- 仅使用 Mojang 官方版本清单与资源 CDN；不实现任何认证绕过。
- 离线档案只生成本地玩家名与离线 UUID，不代表拥有 Minecraft 正版授权；请支持正版。
- 渲染进程启用 `contextIsolation` 与 `sandbox`，禁用 Node；文件、网络与进程能力通过白名单 IPC 暴露。
- Microsoft 登录使用官方 OAuth 2.0 设备代码流，不接触密码；应用内置 Glastra 的公共 Azure 客户端 ID（非机密），用户无需配置。Fork / 开发可通过 `GLASTRA_MS_CLIENT_ID` 环境变量覆盖（旧版 `microsoftClientId` 设置仍兼容）。访问 / 刷新令牌经 `safeStorage` 加密保存在本机，仅用于 Xbox Live / Minecraft 认证及刷新皮肤；「刷新皮肤」可以在不重新登录的情况下重新读取 Mojang 档案与皮肤 URL。

## 验证记录

- `npm test`：153 个单元测试通过（设置迁移与更新通道默认值、账户、Microsoft 认证链 / 皮肤 URL 规范化 / **内置客户端 ID 回退与覆盖优先级** / **刷新皮肤会话**、皮肤头像裁剪几何、实例/复制/编辑、**快速实例创建与复用**、实例归档安全与封面归档往返、实例磁盘占用分类统计与缓存、清理动作与安全删除（**不清理自动备份**）、存档备份与恢复安全、**自动备份的整目录变更检测 / 前缀相近世界隔离 / 三份保留 / 自动标记与恢复**、**实例级启动设置持久化 / 归档往返 / 复制**、**Java 运行时选择优先级**、**本地 .mrpack / CurseForge 预览与本地安装**、**目录迁移的预览 / 冲突跳过 / 选项与源目录保护**、镜像映射与回退、启动诊断分类、Fabric/NeoForge/Forge 版本解析、本地库规划、实例内容/资源包选择、Forge / NeoForge `mods.toml` 元数据、模组版本原地切换与来源记录、显式清空当前实例、**自动更新状态机 / 安装保护**、Modrinth 依赖/安装/更新检查（含目录范围）、整合包来源追踪与原地升级、更新通道过滤与防降级、整合包安装/升级取消、`.mrpack` 解析与安装逐文件进度、CurseForge 代理搜索/详情/模组与资源包/光影安装、CurseForge 整合包 manifest 解析/安装/取消、CurseForge 整合包更新检测/原地升级/通道/取消、服务器状态解析（协议号/玩家样本）与延迟历史持久化、快速加入与启动参数、版本清单、Java 解析、i18n、Java provisioner）
- `npm run test:integration`：真实下载 Mojang 26.3（客户端 41 MB + 5,147 个资源，约 485 MB）、安装 Temurin 25 JRE，并生成 40 参数启动命令
- `npm run test:e2e`：Electron 窗口、账户创建、逐字符输入焦点保持、窗口最大化/还原、官方目录切换、实例创建/删除、服务器添加/删除通过
- `npm run test:e2e:launch`：真实启动 Minecraft 26.3，日志出现 `Setting user: TestPlayer`、OpenAL、纹理图集加载，随后由启动器停止
- 目录切换验证：使用官方结构的 `.minecraft`，识别 1 个已安装版本并真实启动 26.3
- 实例启动验证：从隔离实例启动 26.3，游戏日志写入 `instances/<id>/logs/latest.log`
- Fabric 启动验证：实例选择 Fabric 0.20.1 + Minecraft 26.3，日志出现 `Loading Minecraft 26.3 with Fabric Loader 0.20.1`
- NeoForge 验证：安装器生成 `neoforge-26.3.0.113`，实际启动日志出现 `NeoForge mod loading, version 26.3.0.113`；再次启动走缓存跳过安装器
- Forge 验证：安装器生成 `26.3-forge-66.1.9`，实际启动加载 `ForgeMod`；空 URL 的本地 patched client JAR 通过 classpath 使用
- 实例归档验证：导出排除 `logs/`，导入生成新 ID 并复制模组内容；路径穿越归档被拒绝且不留下半成品实例
- 整合包验证：真实搜索 Modrinth 26.3 整合包；`.mrpack` 索引解析、依赖加载器识别、`env.client=unsupported` 跳过、`overrides` 应用与路径穿越拒绝均有测试覆盖
- 实例内容验证：读取 `fabric.mod.json`、资源包 `pack.mcmeta`，模组启用/禁用/删除与目录打开通过
- Modrinth 验证：真实搜索 Fabric API/Fresh Animations；模组与资源包安装成功；依赖解析、SHA-1 校验、重复检测通过单元测试
- 启动目标与模组版本回归（v0.32.0）：在真实界面由 Playwright 验证——版本页选择 26.3 后首页显示并可切换版本 / 实例，点击选择器不再跳转实例页，下拉完整可见且滚动菜单内部不会关闭；Sodium 仅实际安装的版本标记「已安装」，切换版本原位替换旧文件；安装依赖已存在的 Sodium Extra 只弹出一次「已安装 1 个文件」，不再同时提示“已跳过”；纯版本模式下发现页仍回退到首个实例可用。
- 快速实例隔离（v0.33.0）：真实启动 Minecraft 26.3，运行进程 `--gameDir` 指向 `instances/<id>`，`logs/latest.log` 与 `options.txt` 均写入该实例目录；启动对话框提示会创建独立实例。
- 代码签名管线（v0.33.0）：临时自签名证书完成构建 → `Get-AuthenticodeSignature` 返回签名者 `CN=Glastra Local Signing Test` → `app-update.yml` 写入 `publisherName` → `latest.yml` / `.blockmap` 校验通过（仅本地验证，自签名证书不发布）。
- 自动更新端到端（v0.33.0 → v0.33.1）：已安装 v0.33.0 启动后自动检查、后台下载并显示“新版本 v0.33.1 已就绪”与侧栏提示；点击「重启并安装」后执行 `--updated /S --force-run`，安装包版本变为 v0.33.1，应用自动重新打开（主日志 `Glastra started … version: 0.33.1`）并确认已是最新。
- 自动更新端到端（v0.33.1 → v0.34.0）：已安装 v0.33.1 自动检查并差量更新，界面显示「新版本 v0.34.0 已就绪」；点击「重启并安装」后主日志记录 `quitAndInstall` → `Executing: …Glastra-0.34.0-setup-x64.exe --updated,/S,--force-run`，注册表与安装目录 `app.asar` 升到 0.34.0，应用于 15:42:18 自动重新打开。随后以独立测试档案启动已安装的 0.34.0，确认界面显示 `v0.34.0` 且实例页出现「导入整合包」「迁移内容」。`verify-update-e2e.mjs` 的版本轮询曾因 `@electron/asar` 按路径缓存旧 header 而超时（安装本身已完成）；脚本已调用 `uncache` 修复，但不将本次自动脚本记为完整通过。
- 本地整合包导入（v0.34.0）：Playwright 通过真实隐藏文件输入向界面投递 `.mrpack`，预览弹窗显示名称 / 版本 / 游戏版本 / 加载器 / 文件数；点击「创建实例并安装」后真实从 HTTPS 下载文件、写入 `mods/` 与 `overrides/` 配置、生成 `source: local` 的来源记录，内容状态接口返回本地来源且不提供在线更新。CurseForge zip 的 manifest 预览与错误归档拒绝由单元测试覆盖。
- `.minecraft` 迁移（v0.34.0）：在真实界面用目录选择器选择测试游戏目录，预览存档 / 模组 / 资源包 / 光影包 / 游戏设置；迁移后逐项核对目标实例中的 `level.dat`、模组、资源包、光影包与 `options.txt`，同名冲突与源目录不被修改由单元测试覆盖。
- 实例级启动设置与自动备份（v0.34.0）：创建 26.3 快速实例并在编辑弹窗设置内存 2 GB、分辨率 1600×900、Temurin 25 与自动备份；启动弹窗显示「实例覆盖」；真实启动进程命令行核对 `-Xmx2048M`、`--width 1600`、`--height 900`、`--gameDir` 指向实例目录且可执行文件为所选 Java；启动前自动生成含 `level.dat` 与区域文件的 `glastra-auto-*.zip` 备份。未变化存档不重复备份与 3 份保留策略由单元测试覆盖。
- 早期功能回归（v0.34.0）：`npm run test:e2e` 4 项通过；`verify-launch-target.mjs`、`verify-mod-install.mjs`、`verify-quick-instance.mjs` 均重新通过；修复全局手动指定 Java 被按版本号排序忽略的问题，并补充 Java 运行时选择单测。
- 资源包/光影选择：`options.txt` 与 Iris 配置写入通过单元测试
- Microsoft 认证：设备代码、Xbox Live、Minecraft 认证与启动参数通过 mock 测试；内置公共客户端 ID 默认值与环境变量 / 旧设置覆盖优先级有单元测试（`GLASTRA_MS_CLIENT_ID` > `microsoftClientId` > 内置默认值）；已使用真实 Microsoft 账户完成设备代码登录，并在侧栏 / 账户弹窗渲染真实皮肤头像。
- 刷新皮肤：单元测试覆盖刷新成功、皮肤无变化、离线账户与缺失会话；账户弹窗中刷新按钮的加载态、本地化过期提示与复位通过 Playwright 验证，并在真实 Microsoft 账户上完成一次真实刷新（提示「皮肤已是最新」）。
- 封面与自定义背景：选择 / 替换 / 移除、JPEG 压缩（960px / 1920px）、首页主视觉、暗色背景遮罩与 1080px 布局均通过 Playwright 验证；封面归档往返有单元测试。
- 视觉检查：1320×840 与 1080×760 下六页无横向溢出；主要内容弹窗不含小于 10px 的文字；浅色 / 暗色页面与弹窗截图见 `docs/screenshots/`。
- 服务器验证：本地假服务器返回 Minecraft 状态包，UI 显示版本/人数/MOTD/延迟；快速加入实际触发 Minecraft 26.3 的 `Connecting to 127.0.0.1, <port>`（1.20+ 使用 `--quickPlayMultiplayer`，旧版回退 `--server`/`--port`）
- `electron-builder --dir`：打包产物复制到 `%LOCALAPPDATA%\Programs\Glastra` 后可正常启动；直接放在开发工作区可能受 ACL 限制

## 已知限制

- Windows 是当前首要验证平台；macOS / Linux 已按可移植架构编写，但尚未完成真机打包验证。
- 自动 Java 下载目前只支持 ZIP 包（Windows 可用）。macOS/Linux 的 Adoptium 包为 `.tar.gz`，需要补充解压实现后才能自动准备 Java；也可以手动指定已有 Java。
- 自动更新已启用（GitHub Releases 稳定通道）；**代码签名管线已就绪并完成自签名验证，但公开 Release 仍缺少可信证书，因此安装包暂未签名**；服务器自动发现尚未实现。
- Microsoft 登录使用公共客户端设备代码流，已通过 Mojang 审核；内置 Glastra 公共客户端 ID，普通用户无需配置。Fork / 自托管构建可用 `GLASTRA_MS_CLIENT_ID` 覆盖，或沿用旧的 `microsoftClientId` 设置。
- Modrinth 安装是第三方内容，模组代码未经 Glastra 审核；请只安装可信来源并遵守平台条款。
- 离线模式仅适用于本地游戏；部分服务器会拒绝离线账号。

## 参与贡献

欢迎提交 [Issue](https://github.com/onlyryx/Glastra/issues) 与 Pull Request！开始前请阅读：

- [CONTRIBUTING.md](CONTRIBUTING.md)：开发环境、代码地图、IPC / i18n / 主题 / 测试约定与提交流程
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)：社区行为准则
- [SECURITY.md](SECURITY.md)：漏洞报告的私密渠道与范围（**不要在公开 Issue 中粘贴令牌**）
- [CHANGELOG.md](CHANGELOG.md)：按版本记录的功能与修复

维护者视觉核验脚本位于 [`scripts/verify/`](scripts/verify/README.md)，可复现的端到端测试位于 [`tests/e2e/`](tests/e2e/)。CI 在 Windows 上执行类型检查、单元测试与生产构建。

## License

[Apache License 2.0](LICENSE) © 2026 Glastra contributors · 项目仓库：[onlyryx/Glastra](https://github.com/onlyryx/Glastra) · 归属声明见 [NOTICE](NOTICE)

Glastra 与 Mojang Studios、Microsoft 无隶属关系；Minecraft 是 Mojang Studios 的商标。请支持正版游戏。
