# 凭据输入框用 type="text" 加 CSS 掩码，不用 type="password"

页面里只要有 `type="password"` 框，Chrome 就会把搜索表单的提交当成登录并弹出「保存密码」；在保存过 JAVDB 账号的站点上，浏览器和密码管理器扩展还会把 JAVDB 账号回填进 WebDAV 密码框和 Git 访问令牌框。所以脚本里的凭据输入框都用 `type="text"`，靠内联 `-webkit-text-security: disc` 显示圆点，并带上各家密码管理器的忽略属性。

## 备选方案

- **保留 `type="password"`，靠 `autocomplete="off"` 阻止回填**：Chromium 对保存过凭据的站点会忽略 `autocomplete="off"`，回填和「保存密码」提示照旧出现。

## 后果

- 掩码依赖非标准属性 `-webkit-text-security`，不支持它的浏览器会明文显示这些框。
