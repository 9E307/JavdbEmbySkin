# 排行榜先读同源网页会话，失败后再走移动端接口

TOP250 与热播榜均有两个数据源：同源网页（`/rankings/top`、`/rankings/playback`）依赖网页登录态（其中热播榜需网页 VIP）；移动端接口按需携带 `APP_AUTH_KEY` 的 Bearer 令牌。`fetchTop` 先用 `fetchOfficialTop` 读网页，失败且有 `APP_AUTH_KEY` 时再调 `fetchTopViaMobileApi`；`fetchPlayback` 同样先用 `fetchOfficialPlayback` 读 `/rankings/playback?p=...`（校验最终响应路径，防止非 VIP 302 跳转 `/plans` 时误解析套餐页 HTML），失败后回退 `fetchPlaybackViaMobileApi` 并按需携带 `Bearer` 令牌，使已登录网页 VIP 的用户不必另行配置令牌。

## 备选方案

- **只用移动端接口**：已登录网页的用户也要先配置令牌才能看 TOP250；热播榜移动端接口收紧后，无移动端令牌的网页 VIP 用户也会无法查看。

## 后果

- 未登录时 `/rankings/top`、`/rankings/playback` 可能返回跳转 `/login` 或 `/plans` 的脚本或 302 重定向。`fetchOfficialTop` 与 `fetchOfficialPlayback` 通过响应路径校验、脚本模式匹配与解析结果校验判定会话不可用，JAVDB 改版会影响这个判定。
- 两套榜单共享 `classifyMobileJwtError` 的严格令牌失效判定：仅在携带移动端令牌且返回 HTTP 401，或 HTTP 403 且解析出的 JSON 错误体明确包含 `JWTVerificationError` 动作或令牌/鉴权失效语义（`token` / `jwt` / `auth` / `expired` / `unauthorized`）时才归为 `JWTVerificationError` 并清除 `APP_AUTH_KEY`。Cloudflare/WAF 拦截页、通用 403、HTTP 500 或无令牌时的鉴权提示（`PlaybackAuthRequired`）均不清除本地令牌。
