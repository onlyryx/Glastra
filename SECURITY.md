# 安全策略

## 支持的版本

只维护最新发布的版本。请先升级到最新 Release 再复现问题。

| 版本 | 是否支持 |
| --- | --- |
| 最新 `0.x` | ✅ |
| 更早版本 | ❌ |

## 报告漏洞

**请不要在公开 Issue 中粘贴访问令牌、刷新令牌、账户信息或完整的本地路径。**

- 首选：[GitHub 私密漏洞报告（Security Advisories）](https://github.com/onlyryx/Glastra/security/advisories/new)。也可以先通过 [Issue](https://github.com/onlyryx/Glastra/issues) 联系维护者，请只说明需要私密渠道，不要公开漏洞细节。
- 报告时请尽量包含：受影响版本、复现步骤、影响范围、需要的环境条件；如有 PoC，请附最小示例。
- 我们会在确认后尽快回复，并在修复发布后致谢（如你愿意）。

## 重点关注的攻击面

Glastra 会处理本地文件、第三方下载与 Microsoft / Mojang 凭据，以下范围内的报告尤其欢迎：

- Electron 隔离边界（`contextIsolation`、sandbox、CSP、导航与外链限制）
- IPC 参数校验、路径穿越、`file://` 访问越权
- 实例归档、整合包 `.mrpack` / CurseForge 压缩包与 overrides 的解压路径
- 皮肤纹理 URL 校验（仅允许 Mojang 官方纹理主机）
- 令牌存储（`safeStorage` 加密）与刷新流程
- 自动更新与代码签名（尚未启用；接入后纳入范围）

## 不在范围内

- 未修改的第三方模组、资源包、光影或整合包代码本身的问题——请反馈给对应发布者
- 离线模式或第三方服务器拒绝离线账号
- 未签名安装包的 Windows SmartScreen 提示（当前版本的预期行为）
- 需要物理接触已登录桌面或已控制用户操作系统才能利用的问题

## 负责任披露

请在修复发布前避免公开细节；我们会在确认问题后与你约定披露时间。
