# Windows 代码签名

Glastra 的 Windows 安装包通过 `electron-builder` 的 NSIS 签名流程签名；构建脚本会验证 Authenticode 签名并检查自动更新所需的 `publisherName`。

> **当前状态（v0.33.x）**：仓库与发布环境里没有可用的可信代码签名证书，因此公开 Release 仍是 **unsigned**（SmartScreen 会显示未知发布者）。签名管线已实现并用自签名证书完成本地验证；提供证书后即可用同一命令产出受信任的签名安装包。见 [当前限制](#当前限制)。

## 为什么需要签名

- **SmartScreen / 用户信任**：受信任证书可避免“未知发布者”警告，并逐步建立发布者信誉。
- **自动更新完整性**：签名构建会把发布者 CN 写入包内 `app-update.yml` 的 `publisherName`；`electron-updater` 下载更新后会校验安装包 Authenticode 签名和发布者，不匹配则拒绝安装（`ERR_UPDATER_INVALID_SIGNATURE`）。未签名构建会跳过这一步，仅校验 `latest.yml` 中的 SHA-512。

## 方式 A：PFX 证书（OV / EV 或企业证书）

提供以下环境变量即可，`electron-builder` 会自动签名 exe 与卸载程序（含 RFC 3161 时间戳）：

```powershell
$env:CSC_LINK = 'C:\secure\glastra-codesign.pfx'   # 也支持 base64 内容
$env:CSC_KEY_PASSWORD = '<pfx password>'
node scripts/build-release.mjs --require-signing
```

- `CSC_LINK` 支持本地路径、URL 或 base64；也兼容 `WIN_CSC_LINK`。
- 证书所在机器需信任其证书链；EV 证书若使用硬件令牌，按供应商文档配置（例如 `certificateSubjectName` / `certificateSha1`）。
- `electron-builder` 会从证书推导 `win.publisherName` 并写入 `app-update.yml`；构建脚本会校验签名状态必须为 `Valid`（除非显式传入 `--allow-untrusted-signature` 做本地测试）。
- 时间戳默认使用 `http://timestamp.digicert.com`；可通过 `win.signtoolOptions.rfc3161TimeStampServer` 覆盖。

> 如果证书不受信任（例如自签名），Windows 会显示未知发布者，自动更新也会因 `verifySignature` 校验失败而拒绝安装；这只能用于本地验证管线，**不要**发布为正式版本。

## 方式 B：Azure Trusted Signing

准备 Azure Trusted Signing 账号、证书配置文件与 Entra ID 应用凭据，然后设置：

```powershell
$env:AZURE_TENANT_ID = '<tenant id>'
$env:AZURE_CLIENT_ID = '<client id>'
$env:AZURE_CLIENT_SECRET = '<client secret>'
$env:AZURE_TRUSTED_SIGNING_ENDPOINT = 'https://<region>.codesigning.azure.net'
$env:AZURE_TRUSTED_SIGNING_ACCOUNT = '<code signing account name>'
$env:AZURE_TRUSTED_SIGNING_CERTIFICATE_PROFILE = '<certificate profile name>'
$env:AZURE_TRUSTED_SIGNING_PUBLISHER_NAME = '<publisher CN / organization>'
node scripts/build-release.mjs --require-signing
```

`scripts/build-release.mjs` 会生成临时配置，把上面的值映射为 `win.azureSignOptions` 并调用 `electron-builder`；构建完成后删除临时文件。`publisherName` 必须与 Trusted Signing 证书的发布者完全一致，否则自动更新会拒绝新版本。Azure Trusted Signing 的 PowerShell 依赖由 `electron-builder` 按其文档处理。

## 本地验证签名管线（自签名证书）

没有可信证书时，可用下面的脚本完成一次**本地测试构建**（输出到 `artifacts/signing-check/`，不会覆盖 `release/`，也不会发布）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify\verify-signing-pipeline.ps1
```

脚本会：

1. 在 `Cert:\CurrentUser\My` 生成临时的自签名 Code Signing 证书（2 天有效，随机密码，导出到 `artifacts/signing-check/`）；
2. 用 `CSC_LINK` / `CSC_KEY_PASSWORD` 调 `scripts/build-release.mjs --allow-untrusted-signature --out artifacts/signing-check/release`；
3. 校验 `Get-AuthenticodeSignature` 返回了签名者信息（自签名状态通常为 `UnknownError`，不是 `NotSigned`）；
4. 校验签名的安装包仍带 `latest.yml` / `.blockmap` / 校验和，且 `app-update.yml` 包含 `publisherName`；
5. 清理临时证书与 PFX（自签名证书**不会**被安装到受信任根存储）。

已验证的结果记录在 README「验证记录」。

## 证书配置与自动更新的关系

- `electron-builder` 的 `win.verifyUpdateCodeSignature` 默认为 `true`：签名构建会把 `publisherName` 写入 `app-update.yml`；未签名构建不会写入，因此更新流程会跳过发布者校验。
- 更换发布者（证书 CN 变化）后，旧版本客户端会把新安装包判为“不是应用所有者签名的更新”。切换证书时请：
  1. 用旧证书发布一个过渡版本（例如 vN+1），或在更新说明中要求用户手动下载安装一次；
  2. 之后的新版本再使用新证书。
- 证书到期前请重新签名构建；已安装的旧版本不会因为旧证书过期而无法检查更新，但新安装包必须能通过当前有效证书验证。
- 构建脚本强制检查 `app-update.yml.publisherName` 存在（有签名时），避免出现“安装包签名了但自动更新仍在跳过校验”的静默降级。

## CI 建议

在 GitHub Actions 的仓库 Secrets 中保存：

- `WINDOWS_CSC_LINK`：PFX 的 base64 或下载 URL
- `WINDOWS_CSC_KEY_PASSWORD`：PFX 密码

构建步骤示例：

```yaml
- run: node scripts/build-release.mjs --require-signing
  env:
    CSC_LINK: ${{ secrets.WINDOWS_CSC_LINK }}
    CSC_KEY_PASSWORD: ${{ secrets.WINDOWS_CSC_KEY_PASSWORD }}
```

随后把 `release/` 下的 `.exe`、`.exe.blockmap`、`latest.yml`、`-SHA256SUMS.txt` 上传到 Release。证书与密码只放在 Secrets 中，**不要提交到仓库**。当前仓库的自动发布由维护者本地执行；未来接入 CI 发布时同样遵循这一清单。

## 当前限制

- 目前没有可用的可信证书，因此公开 Release 为未签名版本；这并不影响功能或自动更新哈希校验，但 SmartScreen 仍会提示“无法验证发布者”。
- 尚未接入硬件令牌 / HSM 专用的 EV 签名流程（`electron-builder` 支持通过 `signtoolOptions` 配置）；如使用 EV 令牌，请按证书供应商的 CI/远程签名指引补充配置。
- 自签名证书测试只证明“签名 → 校验 → 元数据”管线可执行，不代表对最终用户的信任状态。
