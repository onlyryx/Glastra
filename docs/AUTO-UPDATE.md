# 自动更新

Glastra 自 **v0.33.0** 起内置自动更新（[`electron-updater`](https://www.electron.build/auto-update) 6.8.11），更新来源为 GitHub Releases 的稳定通道（[`onlyryx/Glastra`](https://github.com/onlyryx/Glastra)）。

## 用户看到的行为

- 启动约 5 秒后自动检查一次更新，之后每 6 小时重试；不会阻塞启动。
- 发现新版本后**自动在后台下载**安装包（差分下载优先，使用 `.blockmap`）。
- 下载完成后：
  - 侧栏出现「vX.Y.Z 已就绪 · 重启安装」按钮；
  - **设置 → 应用更新**卡片显示「重启并安装」；
  - 同时弹出一条 toast「新版本 vX.Y.Z 已下载」；
  - 直接退出应用时也会自动安装（`autoInstallOnAppQuit`），下次启动即为新版本。
- 「重启并安装」以静默模式运行 NSIS 安装器，安装完成后自动重新打开 Glastra。
- 手动检查：**设置 → 应用更新 → 检查更新**。当前已是最新时会给出单条提示。
- 游戏正在运行（准备中 / 运行中）时禁止重启安装；请先停止游戏。
- 开发模式（`app.isPackaged === false`）和非 Windows 构建中自动更新显示为不可用，不会连接更新服务。
- 需要临时关闭启动自动检查时：设置环境变量 `GLASTRA_DISABLE_AUTO_UPDATE=1`（仍可在设置中手动检查；仅建议用于测试）。

## 更新元数据与文件

`electron-builder` 会生成：

| 文件 | 作用 |
| --- | --- |
| `Glastra-<version>-setup-x64.exe` | 完整安装包（NSIS） |
| `Glastra-<version>-setup-x64.exe.blockmap` | 差分下载块索引 |
| `latest.yml` | 稳定通道的版本、文件名、SHA-512 与大小（**必须上传到 Release**） |
| `win-unpacked/resources/app-update.yml` | 打进安装包的更新源配置（`publish`：GitHub `onlyryx/Glastra`） |
| `Glastra-<version>-SHA256SUMS.txt` | 人工校验用的安装包 SHA-256 |

`latest.yml` 是更新能否工作的关键：**每次 Release 都必须把 `latest.yml` 和 `.blockmap` 与安装包一起上传**，并且 Release 不能是 Draft / Prerelease（稳定通道会忽略预发布）。修改 `latest.yml` 或替换同名资产后，旧客户端将无法校验更新。

## 发布步骤

1. 更新 `package.json` 版本并写 `CHANGELOG.md`。
2. 运行发布构建（会执行类型检查、单元测试、生产构建、NSIS 打包并校验 `latest.yml`）：

   ```powershell
   # 有可信证书时（推荐；缺少凭据会直接失败）
   node scripts/build-release.mjs --require-signing

   # 暂未配置证书时（构建会明确标记 unsigned）
   node scripts/build-release.mjs
   ```

3. 将 `release/` 下的以下四个文件上传到对应 tag 的 GitHub Release：
   - `Glastra-<version>-setup-x64.exe`
   - `Glastra-<version>-setup-x64.exe.blockmap`
   - `latest.yml`
   - `Glastra-<version>-SHA256SUMS.txt`
4. 发布 Release（非草稿、非预发布），并确认它成为 Latest。
5. 用**上一版本已安装的应用**启动并确认：发现新版本 → 下载 → 重启并安装 → 新版本号生效。
6. 验证 `latest.yml` 的 `sha512` / `size` 与实际安装包一致（`scripts/build-release.mjs` 会在构建后自动校验）。

> 不要手工编辑 `latest.yml`，也不要复用已经发布过的 tag；发布有问题的版本后，请提升版本号并发布修复版。
> 预发布版本（`-beta.N`）不会进入默认的稳定更新通道。

## 安全模型

- 更新清单（`latest.yml`）与安装包通过 HTTPS 从 GitHub Releases 获取；`sha512` 校验失败会中止更新。
- **签名构建**：`electron-builder` 会把签名证书的发布者写入 `app-update.yml` 的 `publisherName`；`electron-updater` 下载后会调用 Windows 校验安装包 Authenticode 签名与发布者，不匹配会以 `ERR_UPDATER_INVALID_SIGNATURE` 拒绝安装。
- **未签名构建**：`app-update.yml` 没有 `publisherName`，`electron-updater` 会跳过发布者校验（仅校验 SHA-512）。因此未签名更新只能防传输/清单篡改，不能防 GitHub 账号或 Release 管理权限被攻破；正式分发应使用可信代码签名。详见 [CODE-SIGNING.md](CODE-SIGNING.md)。
- 更改签名证书（发布者 CN）会导致旧客户端拒绝新版本；切换证书时需要用旧证书先发布一个过渡版本，或让用户手动安装一次。
- 更新缓存位于 `%LOCALAPPDATA%\glastra-updater`（electron-updater 默认）。
- 更新日志写入应用主日志（`logs/main.log`，前缀 `[updater]`）。

## 代码地图

| 位置 | 说明 |
| --- | --- |
| `src/main/services/app-update-core.ts` | 更新状态机（check / available / downloading / downloaded / installing / error），不依赖 Electron，可单测 |
| `src/main/services/app-updater.ts` | 绑定 `electron-updater` 与日志、判断平台支持 |
| `src/main/index.ts` | 启动自动检查、向窗口广播状态、退出时停止定时器 |
| `src/main/ipc.ts` / `src/preload/index.ts` / `src/renderer/src/lib/api.ts` | `updates.getState/check/install/onStateChange` IPC |
| `src/renderer/src/lib/useUpdateBridge.ts` | 订阅主进程状态并同步到 store |
| `src/renderer/src/pages/SettingsPage.tsx` | 「应用更新」卡片：状态、进度、检查 / 重启安装 / 查看 Release |
| `src/renderer/src/components/layout/Sidebar.tsx` | 下载中 / 已就绪的侧栏提示 |
| `tests/unit/app-update.test.ts` | 状态机与安装保护的单测 |
| `scripts/build-release.mjs` | 打包 + 签名 + 更新元数据校验 + 校验和 |
| `scripts/verify/verify-update-e2e.mjs` | 已安装旧版 → GitHub 新版本的真实升级核验 |

## 故障排查

- **设置里显示「当前构建不支持自动更新」**：开发模式、非 Windows 或非安装包运行属正常；请用 NSIS 安装后的应用验证。
- **检查更新报 404 / latest.yml 缺失**：确认最新 Release 已上传 `latest.yml` 且不是 Draft/Prerelease。
- **`ERR_UPDATER_INVALID_SIGNATURE`**：新安装包签名者与 `app-update.yml` 中的 `publisherName` 不一致，或证书不受信任；参见 [CODE-SIGNING.md](CODE-SIGNING.md)。
- **重启按钮不可用**：游戏正在运行，或更新尚未下载完成；先停止游戏。
- **下载失败**：检查网络 / 代理；更新服务由 electron-updater 直连 GitHub（不受 Minecraft 下载源设置影响）。失败后可从设置再次检查并重试。

## 本地验证

1. `npm test`：`tests/unit/app-update.test.ts` 覆盖状态机、单次提示、游戏运行保护与自动检查定时。
2. 发布 vN 后安装该版本，再发布 vN+1，运行 `node scripts/verify/verify-update-e2e.mjs` 验证真实「检查 → 下载 → 重启安装 → 版本变化」。
3. 只验证 UI（开发模式）时，设置页会显示自动更新不可用状态；安装版才会出现完整控件。

**v0.33.0 → v0.33.1 实测记录**：在已安装的 v0.33.0 上启动后自动检查到 v0.33.1，后台下载完成并显示“新版本 v0.33.1 已就绪”与侧栏“重启安装”提示；点击“重启并安装”后主进程记录 `Install on explicit quitAndInstall`，以 `--updated /S --force-run` 启动安装器，安装后的 `package.json` 版本为 0.33.1，随后应用自动重新打开（日志 `Glastra started … version: 0.33.1`），并再次检查确认已是最新。单元测试覆盖了显式安装调用与游戏运行保护。
