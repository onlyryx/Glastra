# 贡献指南

感谢你愿意为 Glastra 做贡献。这是一个以 Windows 为优先平台的 Minecraft 启动器，视觉上坚持樱粉玻璃与像素插画语言，功能上强调离线可用、实例隔离与可验证的下载安装流程。

参与前请阅读 [行为准则](CODE_OF_CONDUCT.md) 与 [安全策略](SECURITY.md)。

项目仓库：[onlyryx/Glastra](https://github.com/onlyryx/Glastra) · [Issues](https://github.com/onlyryx/Glastra/issues)

## 开发环境

- Windows 10/11（主要验证平台；macOS / Linux 打包尚未真机验证）
- Node.js 22.12+（推荐 24/26）与 npm
- 首次运行 `npm install` 时会下载 Electron 二进制

```powershell
git clone https://github.com/onlyryx/Glastra.git
cd Glastra
npm install
npm run dev              # electron-vite 开发模式
npm run typecheck        # tsc（node + web 两套配置）
npm test                 # Vitest 单元测试
npm run test:e2e         # 构建 + Playwright Electron 冒烟测试
npm run build            # 类型检查 + 生产构建（out/）
npm run package:win      # Windows NSIS 安装包（release/）
```

> 如果终端里设置了 `ELECTRON_RUN_AS_NODE=1`，Electron 会被当成 Node 执行并直接退出。启动应用或 E2E 前请先清除该环境变量。

本地安装构建产物到用户目录（生成桌面 / 开始菜单快捷方式）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-local.ps1
```

`npm run test:e2e:launch` 会真实下载并启动 Minecraft，耗时且需要网络；只在需要验证启动链路时运行。

Microsoft 登录使用内置的 Glastra 公共客户端 ID，无需本地配置即可测试账户弹窗与设备代码流程。开发或分叉需要自己的 Azure 应用时，设置环境变量 `GLASTRA_MS_CLIENT_ID` 即可覆盖（优先级：环境变量 > 旧版 `microsoftClientId` 设置 > 内置默认值），详见 [docs/MICROSOFT-LOGIN.md](docs/MICROSOFT-LOGIN.md)。

## 代码地图

| 位置 | 内容 |
| --- | --- |
| `src/main/` | Electron 主进程：服务（实例、下载、认证、媒体资源等）与 IPC 注册 |
| `src/preload/` | `contextBridge` 白名单 API |
| `src/renderer/src/` | React 页面、组件、状态、i18n 与全局样式 |
| `src/shared/` | 主/渲染共享的模型、IPC 通道与 Zod 校验 |
| `tests/unit/` | 服务层与工具函数单元测试（Vitest，不启动 Electron） |
| `tests/e2e/` | Playwright Electron 端到端测试 |
| `scripts/verify/` | 维护者视觉/交互核验脚本（需要本机测试档案，见其 README） |
| `docs/` | 架构、设计系统、路线图、Microsoft 登录接入说明 |

更详细的进程模型、服务职责与 IPC 清单见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，视觉令牌与组件约定见 [docs/DESIGN.md](docs/DESIGN.md)。

## 改动约定

- **TypeScript 严格模式**：不引入 `any` 逃避类型；主进程入参先过 Zod。
- **新增 IPC**：同步更新 `src/shared/models.ts`、`src/shared/ipc.ts`、`src/preload/index.ts`、`src/renderer/src/lib/api.ts` 与 `src/main/ipc.ts`；所有入参都要校验。
- **i18n**：界面文案同时补 `zh-CN` 与 `en-US`，`tests/unit/i18n.test.ts` 会检查两边键一致。
- **主题**：浅色 / 暗色都要正常。不要在组件里硬编码浅色背景；需要特殊渐变时加到 `styles/index.css` 并补 `[data-theme='dark']` 覆盖。
- **可访问性**：可交互元素要有可读的 `aria-label` 或文本；弹窗沿用现有焦点管理与 Escape 关闭行为。
- **第三方下载**：保持 SHA-1 / 文件类型校验与非破坏式更新语义；测试全部使用假数据与假网络。
- **不要提交**：`artifacts/`（测试档案、截图、日志）、`release/`、`out/`、任何令牌、真实账户信息或带个人路径的配置。

## 测试要求

- 纯逻辑改动：补对应 `tests/unit/*.test.ts`，并保证 `npm test` 全部通过。
- UI / 交互改动：至少跑 `npm run test:e2e`；涉及布局的改动请在 1320×840 与最小窗口 1080×760 下检查，并尽量附上浅色 + 暗色截图。
- 改动 IPC、认证、下载、解压或文件写入逻辑时，说明你验证了哪些失败与边界场景。

## 提交与 Pull Request

1. Fork 并基于 `main` 新建分支（如 `feat/skin-refresh`、`fix/dark-theme`）。
2. 保持提交聚焦；提交信息建议使用 `feat:` / `fix:` / `docs:` / `ci:` 前缀。
3. 填写 PR 模板，说明动机、实现与验证方式；UI 改动请附前后对比截图。
4. 需要更新文档时同步修改 `README.md`、`docs/` 与 `CHANGELOG.md`。
5. 提交即表示你同意以 [Apache License 2.0](LICENSE) 授权你的贡献；请只提交你有权发布的内容。

## 许可与第三方内容

Glastra 以 [Apache License 2.0](LICENSE) 许可开源，归属声明见 [NOTICE](NOTICE)，与 Mojang Studios、Microsoft 无隶属关系。Minecraft 是 Mojang Studios 的商标。请勿在仓库中分发游戏本体、资源文件或未经授权的第三方内容。
