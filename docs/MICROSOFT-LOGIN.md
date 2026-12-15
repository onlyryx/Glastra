# Microsoft 登录接入

Glastra 使用 **公共客户端 + 设备代码流（Device Code Flow）**。不需要 Client Secret，不需要回调地址，也不需要在客户端保存密码。

## 普通用户：开箱即用

Glastra 已内置自己的公共 Azure 客户端 ID（**客户端 ID 是公开标识，不是机密**），并通过了 Mojang 的第三方启动器审核。因此无需申请 Azure 应用，也无需在设置中填写任何内容：

1. 打开账户窗口（点击侧栏左下角的账户卡片）。
2. 点击 **使用 Microsoft 登录**。
3. 浏览器会打开 Microsoft 验证页面，输入窗口中的验证码（出现时会自动复制到剪贴板）。
4. 完成后返回 Glastra，账户会自动加入并切换为当前账户。

设置页不再显示 Client ID 字段。旧版本保存过的 `microsoftClientId` 仍会继续生效，无需手动清理。

登录成功后，可以在账户列表中点击 **刷新皮肤**，通过已保存的刷新令牌重新读取 Mojang 档案与最新皮肤 URL，无需重新登录。

## 开发者与分叉

内置客户端 ID 位于 [`src/shared/constants.ts`](../src/shared/constants.ts)：

```ts
export const DEFAULT_MICROSOFT_CLIENT_ID = '…'
```

客户端 ID 的解析优先级：

1. 环境变量 `GLASTRA_MS_CLIENT_ID`（推荐给开发 / 自托管构建）
2. 设置文件里的 `microsoftClientId`（旧版本兼容）
3. 内置的 `DEFAULT_MICROSOFT_CLIENT_ID`

如果分叉要使用自己的 Azure 应用，需要完成下面两部分。

### 1. Azure 应用注册

1. 登录 [Azure Portal](https://portal.azure.com/)。
2. 打开 **Microsoft Entra ID → 应用注册 → 新注册**。
3. 名称可以填写 `Glastra`。
4. 受支持的帐户类型选择 **仅个人 Microsoft 帐户**。
   - Glastra 当前使用 `https://login.microsoftonline.com/consumers`。
5. 注册完成后复制 **应用程序（客户端）ID**，设置为 `GLASTRA_MS_CLIENT_ID` 或修改内置常量。
6. 打开 **身份验证 → 添加平台 → 移动和桌面应用程序**。
   - 勾选 `https://login.microsoftonline.com/common/oauth2/nativeclient`。
   - 不要选择 Web 或 SPA 平台。
7. 在 **身份验证 → 高级设置** 中把 **允许公共客户端流** 设为 **是**，然后保存。
   - 设备代码流需要这个开关。
   - 只勾选公共客户端开关但不添加“移动和桌面应用程序”平台，会出现 `AADSTS70002: The provided client is not supported for this feature. The client application must be marked as 'mobile.'`
8. 不需要创建客户端密码，不需要配置自定义重定向 URI。

### 2. Mojang 白名单

即使 Azure 登录成功，Minecraft Services 仍会拒绝未备案的第三方启动器 Client ID，通常表现为 `Invalid app registration`。

需要到 <https://aka.ms/mce-reviewappid> 提交 Client ID 和 Tenant ID 审核。表单需要 Azure 账户对应的联系邮箱、Client ID、Directory (tenant) ID 和简短用途说明。审核按周处理；在通过之前不能把登录视为完成，不要重复提交。

如果注册时选择了多租户 + 个人账户，需要把 `AUTHORITY` 中的 `consumers` 改为 `common`。

## 令牌存储

- Microsoft refresh token 和 Minecraft access token 使用 Electron `safeStorage` 加密保存在本机。
- access token 过期时，启动前会自动刷新并重新完成 Xbox Live / Minecraft 认证。
- 令牌不会发送给第三方，也不会写入日志。
- 不要在 Issue、截图或日志中粘贴令牌；Client Secret 永远不需要，也不要写入代码或提交。
