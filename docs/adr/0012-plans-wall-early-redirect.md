# 非会员被 302 到 /plans 后，由顶层守卫推断原目标并改道

非会员访问 TOP250、热播榜和 LTX 筛选时，JAVDB 服务端把请求 302 到 `/plans` 下的会员购买页，脚本拿不到原请求，只能在落到 `/plans` 之后从查询串和 `document.referrer` 推断用户原本要去哪里。主初始化之前有一段顶层 `/plans` 守卫，只在插件「绕过JAVDB限制」（`reviewListInfinite`）开启且判定为非会员时按 LTX、TOP250、热播榜的顺序匹配，命中就用 `location.replace` 改道，都不命中就保留会员页。LTX 改去标签页 `/tags?c7=390`；榜单改去非会员可访问的 `/advanced_search` 并带上脚本自有标记 `handleTop` / `handlePlayback`，由 `Top250ViewManager` 在这个宿主页上拉取并渲染榜单。

## 备选方案

- **只在点击层拦截受限链接**：地址栏输入、新标签或中键打开、外部链接进入都不产生点击事件，仍会落到 `/plans`。点击拦截只作为 LTX 按钮的补充（`LtxViewManager.initClickGuards`）。
- **三类都不命中时兜底跳热播榜**：用户主动打开的会员页和识别不出的来源都会被送进热播榜。

## 后果

- 会员身份只能从导航栏的徽章推断，识别失败的会员也会被改道；`javdb_is_vip` 是留给这种情况的手动覆盖。
- 防循环没有计数器，依赖两点：目标地址都不在 `/plans` 下；`replace` 之后新页面的 `document.referrer` 是 `/plans` 地址，排行榜来源判断不会再次命中。
- 页内路由不会重新执行顶层守卫，`checkRouteChange` 要单独处理落到 `/plans` 的情况。
