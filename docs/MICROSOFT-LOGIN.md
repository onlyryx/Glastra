# Microsoft 登录接入

Glastra 使用 **公共客户端 + 设备代码流（Device Code Flow）**。不需要 Client Secret，不需要回调地址，也不需要在客户端保存密码。

## Azure 应用注册

1. 登录 [Azure Portal](https://portal.azure.com/)。
2. 打开 **Microsoft Entra ID → 应用注册 → 新注册**。
3. 名称可以填写 `Glastra`。
4. 受支持的帐户类型选择 **仅个人 Microsoft 帐户**。
   - Glastra 当前使用 `https://login.microsoftonline.com/consumers`。
5. 注册完成后复制 **应用程序（客户端）ID**。
6. 打开 **身份验证 → 添加平台 → 移动和桌面应用程序**。
   - 勾选 `https://login.microsoftonline.com/common/oauth2/nativeclient`。
   - 不要选择 Web 或 SPA 平台。
7. 在 **身份验证 → 高级设置** 中把 **允许公共客户端流** 设为 **是**，然后保存。
   - 设备代码流需要这个开关。
   - 只勾选公共客户端开关但不添加“移动和桌面应用程序”平台，会出现 `AADSTS70002: The provided client is not supported for this feature. The client application must be marked as 'mobile.'`
8. 不需要创建客户端密码，不需要配置自定义重定向 URI。

## Mojang 白名单

即使 Azure 登录成功，Minecraft Services 仍会拒绝未备案的第三方启动器 Client ID，通常表现为 `Invalid app registration`。

需要到下面提交 Client ID 和 Tenant ID 审核：

- <https://aka.ms/mce-reviewappid>

表单需要 Azure 账户对应的联系邮箱、Client ID、Directory (tenant) ID 和简短用途说明。审核按周处理；在通过之前不能把登录视为完成。不要重复提交。

## 在 Glastra 中配置

打开 **设置 → Microsoft 登录**，粘贴 **Azure Client ID** 并保存，然后：

1. 打开账户窗口。
2. 点击 **使用 Microsoft 登录**。
3. 浏览器会打开 Microsoft 验证页面，输入窗口中的验证码。
4. 完成后返回 Glastra，账户会自动加入并切换为当前账户。

Client ID 是公开标识，可以出现在客户端；**不要**把 Client Secret 发到聊天或写入代码。Glastra 不会使用 Client Secret。

## 令牌存储

- Microsoft refresh token 和 Minecraft access token 使用 Electron `safeStorage` 加密保存在本机。
- access token 过期时，启动前会自动刷新并重新完成 Xbox Live / Minecraft 认证。
- 令牌不会发送给第三方，也不会写入日志。

## 真实联调所需信息

需要：

- Azure 应用的 **Application (client) ID**
- 用于 Mojang 审核的 **Directory (tenant) ID**（不需要发给 Glastra）

不需要：

- Client Secret
- 自定义重定向 URI
- 在客户端保存密码

如果注册时选择了多租户 + 个人账户，Glastra 的 authority 需要从 `consumers` 改为 `common`。
