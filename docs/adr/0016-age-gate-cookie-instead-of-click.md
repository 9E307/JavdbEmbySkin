# 年龄确认靠预写 over18 Cookie 并移除模态层完成，不点击确认链接

JAVDB 对没有 `over18=1` Cookie 的访客在 HTML 里直接输出年龄模态层，官方确认链接由服务端写入 Cookie 后整页重定向；脚本以 `document-idle` 运行，首个页面的模态层在脚本启动前就已经在 DOM 里。仅在皮肤开启（`enabled`）且非鉴权页下，脚本写入 `over18=1`（`path=/`，有效期 10 年），让服务端之后不再输出模态层，当前页已有的模态层直接从 DOM 移除，全程不点击任何链接，页面不刷新。

## 备选方案

- **点击官方确认链接**：服务端整页重定向，当前页面状态、皮肤视图和已加载的列表全部丢失。
- **在全文档按含「18」的文本找按钮点击**：番号、日期、排名里大量出现 18，会把影片卡片当成确认按钮点开，在没有弹窗拦截的环境里反复打开同一个详情页。
- **只写 Cookie、不动 DOM**：首个页面的模态层已经在 HTML 里，用户要手动刷新一次才能使用页面。

## 后果

- 皮肤开启过并写入过 Cookie 时，有效期 10 年的 Cookie 会留在浏览器里；关闭态或首次安装时不再写入 Cookie 也不移除原生模态层。
- 网页端通过 HttpOnly 写入的 `over18` 对 `document.cookie` 不可见，因此使用 `ageGateCookieAttempted` 保证每页最多尝试补写一次 Cookie，并在 `removeEmbyDOM` / `applySkin` 里经 `clearDelayedSkinTimers` 清理首屏 `ageGateTimer`。
