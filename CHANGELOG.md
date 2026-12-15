# 更新日志

本项目遵循「一整版验收通过后再发版」的节奏，版本号采用 `MAJOR.MINOR.PATCH`。
完整的历史清单见 [docs/ROADMAP.md](docs/ROADMAP.md)。

## 0.33.0 — 2026-12-16

**自动更新**
- 接入 `electron-updater` 6.8.11 与 GitHub Releases 稳定通道：启动约 5 秒后自动检查、后台自动下载，退出应用时自动安装；设置 →「应用更新」提供手动检查、下载进度、重启并安装、更新说明入口。
- 侧栏显示「下载中」/「已就绪 · 重启安装」提示，下载完成后弹出单条 toast；游戏运行或更新未就绪时禁止重启安装。
- `electron-builder.yml` 显式配置 GitHub 发布源；`scripts/build-release.mjs` 在**打包后**校验 `latest.yml` 的版本 / 大小 / SHA-512、`app-update.yml`、生成 `SHA256SUMS` 并检查 Authenticode 签名。
- 发布时必须同时上传 `.exe`、`.exe.blockmap`、`latest.yml` 与 `SHA256SUMS`；完整流程见 [docs/AUTO-UPDATE.md](docs/AUTO-UPDATE.md)。

**代码签名管线**
- 支持 PFX（`CSC_LINK` / `CSC_KEY_PASSWORD`）与 Azure Trusted Signing（`AZURE_TRUSTED_SIGNING_*` + Entra 凭据）；`--require-signing` 在缺少凭据或签名不可信时使构建失败。
- 签名构建会把证书发布者写入 `app-update.yml` 的 `publisherName`，从而启用 electron-updater 的安装包 Authenticode / 发布者校验；构建脚本强制检查该字段存在。
- 新增 `scripts/verify/verify-signing-pipeline.ps1`：用临时自签名证书验证“签名 → Authenticode 校验 → 更新元数据 → publisherName”全链路（仅本地测试，不发布自签名包）。
- 新增 [docs/CODE-SIGNING.md](docs/CODE-SIGNING.md)，涵盖两种签名方式、证书轮换、CI Secrets 与 SmartScreen 说明。
- 当前没有可用的可信代码签名证书，因此公开 Release 仍是 **unsigned**；签名管线已就绪并验证。

**快速实例隔离修复**
- 修复从版本页 / 首页选择版本直接启动时落入共享 `.minecraft`（或设置的游戏目录）的问题：首次启动自动创建并复用独立「快速实例」（`instances/<id>`，`quick: true`），存档、模组、设置与日志均写入实例目录。
- 快速实例按 Minecraft 版本复用；启动/运行对话框显示快速实例名，后续可从实例库像普通实例一样管理；启动前提示将创建独立实例。
- 已在真实 Minecraft 26.3 启动中核对进程 `--gameDir` 与实例内 `logs/latest.log` / `options.txt`；旧的 `.minecraft` 数据不会被自动迁移。
- 单元测试 138 个通过（新增 7 个：快速实例创建/复用与更新状态机）；新增 `verify-quick-instance.mjs`、`verify-update-e2e.mjs`、`verify-signing-pipeline.ps1` 维护者核验脚本。

## 0.32.0 — 2026-12-16

**启动目标与模组版本修复**
- 首页启动目标改为统一选择器：同一个菜单可在实例与游戏版本之间切换；点击不再跳转到实例页。下拉改用 Portal 渲染，修复被主视觉区 `overflow-hidden` 裁剪、以及滚动菜单内部时误关闭的问题。
- 在版本页（或首页）选择版本会清除当前实例并成为首页启动目标；选择实例后恢复实例模式；纯版本模式下发现页自动回退到首个实例，显式清空当前实例的状态可在重启后保留。
- 修复「安装模组的一个版本后，所有版本都显示已安装」：详情页只按实际落盘的版本文件标记唯一已安装版本，其他版本显示「切换到此版本」。
- 安装另一版本会原地替换旧版本文件；新增 `.glastra-mods.json` 来源记录，并兼容旧安装（按 mod id 或项目历史版本文件名识别）。资源包与光影详情页也会按实际文件标记已安装版本。
- 修复安装时同时提示「已安装 1 个文件」与「已跳过一个文件」：已满足的依赖静默跳过，安装成功只显示一条成功提示；重复安装已装版本则显示单条「这个版本已经安装，无需重复安装」。
- 新增 Forge / NeoForge 的 `mods.toml` 元数据读取（名称、版本、作者），改善内容管理与已安装识别。
- 单元测试 131 个通过（新增版本切换、旧安装兼容、toml 元数据与清空当前实例测试）；`npm run test:e2e` 4 项通过；新增 `scripts/verify/verify-launch-target.mjs` 与 `verify-mod-install.mjs` 覆盖上述两个问题的真实界面回归。

## 0.31.0 — 2026-12-16

**Microsoft 登录开箱即用**
- 内置 Glastra 的公共 Azure 客户端 ID（`DEFAULT_MICROSOFT_CLIENT_ID`，非机密），普通用户无需再申请 Azure 应用或填写 Client ID。
- 设置页移除「Microsoft 登录」配置卡片；同步移除旧的 `accounts:microsoft-configured` IPC 与“前往设置”分支。
- 账户弹窗的 Microsoft 登录卡片始终可用，并新增一行设备代码登录说明（不会接触密码）。
- 客户端 ID 解析优先级：`GLASTRA_MS_CLIENT_ID` 环境变量 > 旧版 `microsoftClientId` 设置 > 内置默认值；已有自定义配置继续兼容。
- 新增单元测试覆盖默认客户端 ID、环境变量覆盖与旧设置覆盖（共 127 个单元测试）。
- [docs/MICROSOFT-LOGIN.md](docs/MICROSOFT-LOGIN.md) 拆分为“普通用户开箱即用”与“开发者 / 分叉”两部分。

## 0.30.0 — 2026-12-16

**刷新皮肤**
- 账户弹窗中每个 Microsoft 账户新增「刷新皮肤」按钮：使用已保存的刷新令牌重新获取 Mojang 档案，无需重新走设备代码登录。
- 新皮肤 URL 会立即更新到侧栏、账户弹窗与所有头像位置；无变化时提示「皮肤已是最新」，登录过期时给出本地化提示。
- 抽出 `refreshMinecraftSession` 复用令牌刷新流程；补充刷新成功 / 无变化 / 离线账户 / 缺失会话单元测试。

**最后一轮 UI 细节打磨**
- 修复暗色主题下分段控件（语言、下载源、更新通道、版本筛选）激活项白底白字的问题。
- 发现页工具栏重构：来源切换固定在页签行右侧，搜索框独立一行，不再跨面板边缘浮动，Modrinth 与 CurseForge 布局一致。
- 发现页结果卡片增强描边与层次；搜索框在浅色下更清晰；「关于」卡片改为横跨两列，消除设置页右侧空白。
- 侧栏底部状态补上「就绪」文案；实例卡片在 1080px 窗口下将「设置封面」折叠为图标按钮，避免标题被过度截断；暗色下实例图标磁贴改为低亮度。
- 账户弹窗列表项、Microsoft 登录卡片与刷新按钮的尺寸、间距统一；修复错误提示在中文界面夹带英文原文的问题（登录过期专属提示）。

**开源准备**
- 新增 Apache License 2.0 `LICENSE`（含 `NOTICE`）、`CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`、`CHANGELOG.md`。
- 仓库地址：[onlyryx/Glastra](https://github.com/onlyryx/Glastra)。
- 新增 GitHub Issue / PR 模板与 Windows CI（typecheck + 126 个单元测试 + 生产构建）。
- `.gitignore` 覆盖本地测试档案、构建产物与密钥环境；清理临时日志与历史个人验证脚本，仅保留 4 个维护者视觉核验脚本（`scripts/verify/`）。
- README 更新截图、硬件/软件要求、安装与贡献入口；移除过时状态描述。

## 0.29.2 — 2026-12-16

- 修复 Microsoft 皮肤头像裁剪：64 网格纹理缩放改为 `size × 8`、脸部位移 `-size,-size`、帽子层 `-5×size,-size`，修正此前显示成整张皮肤表局部错位的问题。
- 抽出 `skinAvatarLayers()` 几何函数并补充 2 个单元测试；40px 侧栏头像与原始皮肤裁切逐像素比对误差为 0。
- 头像增加细描边、轻微阴影与 8px 圆角；账户弹窗 28px 头像同步修复。

## 0.29.1 — 2026-12-16

- 默认封面横幅彻底隐藏：未设置封面的实例卡片恢复紧凑布局（194px）。
- 「设置封面」入口移至实例标题右侧；设置真实封面后才展开 144px 横幅，并提供更换 / 移除按钮。
- 卡片底部信息与操作行收成一组并贴底对齐，同一行混合封面 / 无封面卡片时按钮行保持对齐。
- 自定义背景卡片重新排版；分段按钮不再折行。

## 0.29.0 — 2026-12-16

- 实例封面：本地 PNG / JPG → 960px 宽 JPEG 存入 `instances/<id>/cover.jpg`；随复制、导出与导入迁移。
- 首页主视觉展示当前实例封面；未设置时保留樱花像素插画。
- 自定义启动器背景：设置 → 外观，1920px 宽 JPEG，存于用户数据目录；浅色 / 暗色主题各有可读性遮罩。
- 实例内容、存储明细、账户与启动弹窗字号上调，服务器详情信息区放大；新增图片选择对话框标题本地化。
- 默认封面于 0.29.1 移除。

## 0.28.0 — 2026-12-16

- 界面升级：264px 图标磁贴侧栏、超大标题与主视觉、放大的卡片 / 搜索 / 标签 / 弹窗与间距。
- 首页主视觉加高并增加柔光层；启动按钮与实例选择加大；按钮主色与阴影增强；浅色 / 暗色同步适配。

## 0.27.0 — 2026-12-15

- 整合包更新通道：正式版仅 Release；测试版包含 Beta / Alpha。适用于 Modrinth 与 CurseForge 的更新检测、升级与默认安装选择。
- 追踪记录新增发布时间，切换通道不会提示降级。

## 0.17.0 – 0.26.0 — 2026-12

- 暗色主题「夜幕林间」、标签页级更新检查、Microsoft 皮肤头像与 HD / 64×32 兼容。
- 实例磁盘占用统计、分类存储明细、清理动作、存档备份与恢复。
- Modrinth 整合包更新检测 / 原地升级 / 取消；CurseForge 代理接入（模组、资源包、光影、整合包）及 CurseForge 整合包更新。
- 服务器详情（MOTD、玩家样本、延迟曲线、复制地址、快速加入）。
- 完整 0.17–0.26 清单见 `docs/ROADMAP.md`。

## 0.1.0 – 0.16.0 — 2026 年末

- Electron + React + TypeScript 外壳、自定义无边框窗口、樱粉玻璃设计系统。
- 离线账户、Mojang 版本清单、Java 扫描 / 托管运行时、原版安装与启动。
- Fabric / NeoForge / Forge 安装与启动、隔离实例、导入导出、实例内容管理。
- Modrinth 搜索 / 安装 / 依赖解析 / 更新检查、`.mrpack` 整合包、资源包 / 光影选择。
- 动效、暗色主题、设置持久化与基础安全加固（CSP、sandbox、白名单 IPC）。
