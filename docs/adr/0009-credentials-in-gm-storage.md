# 凭据存放在油猴 GM 存储，不放 localStorage

Git 访问令牌、WebDAV 密码和 JAVDB 移动端令牌（`APP_AUTH_KEY`）只经 `secretGet` / `secretSet` / `secretRemove` 写进 GM 存储，键名加 `SECRET_GM_PREFIX` 前缀。`localStorage` 属于 javdb.com 源，JAVDB 自身脚本、广告统计脚本和任何同源注入代码都能读到；GM 存储由脚本管理器保管，页面脚本读不到。旧版留在 `localStorage` 的明文在启动时迁入 GM 存储并删除。

## 备选方案

- **继续放在 `localStorage`**：同源的任何脚本都能读到明文。

## 后果

- 只有在运行环境完全不提供 GM 存储接口（`hasGmSecretStore()` 为假）时才退回 `localStorage`。当 `hasGmSecretStore()` 为真但 `GM_setValue` 抛异常时，`secretSet` 绝不静默降级至 `localStorage`，而是返回 `false`、仅打印键名日志并弹出失败提示；`showLoginModal` 等调用方据此保留登录弹窗并给出行内错误提示，防止明文凭据意外落入同源存储或让用户误以为保存成功。
- 云端备份地址和用户名仍放在 `localStorage`。它们不是机密，但地址决定凭据发往哪里，所以导入备份改变地址时要用户确认。
