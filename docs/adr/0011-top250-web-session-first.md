# TOP250 先读同源网页会话，失败且本地有移动端令牌时才走移动端接口

TOP250 有两个数据源：同源网页 `/rankings/top` 需要网页登录态；移动端接口需要 Bearer 令牌。`fetchTop` 先用 `fetchOfficialTop` 带 Cookie 读网页，失败且有 `APP_AUTH_KEY` 时才调 `fetchTopViaMobileApi`，这样已登录网页的用户不必另外取得令牌。热播榜只来自移动端接口，只需要客户端签名、不需要登录，所以榜单面板默认进入热播榜。

## 备选方案

- **只用移动端接口**：已登录网页的用户也要先配置令牌才能看 TOP250。

## 后果

- 未登录时 `/rankings/top` 返回 HTTP 200 和一段跳转 `/login` 的脚本。`fetchOfficialTop` 靠匹配这段脚本和「解析不到条目」判定会话不可用，JAVDB 改版会影响这个判定。
- 令牌只在接口明确报令牌失效时清除，网页会话过期或网络异常不清除。
