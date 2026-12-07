# 非会员被 302 到 /plans 后，由守卫与 SPA 路由器推断原目标并改道

非会员访问 TOP250、热播榜和 LTX 筛选时，JAVDB 服务端把请求 302 到 `/plans` 下的会员购买页，脚本拿不到原请求，只能在落到 `/plans` 之后统一经 `resolvePlansRedirectTarget` 按 LTX、TOP250、热播榜的顺序推断原目标。主初始化之前的顶层 `/plans` 守卫传入 `{ isSpa: false }`（读取查询串、`document.referrer` 与单次短时效点击意图 `PLANS_INTENT_KEY`），站内 SPA 路由切入 `/plans` 时则由 `checkRouteChange` 传入 `{ isSpa: true, prevHref }`（改用上一路由地址与 `PLANS_INTENT_KEY`，避免读取滞后的 `document.referrer`）。只在皮肤开启（`enabled`）、插件「绕过JAVDB限制」（`reviewListInfinite`）开启且判定为非会员时跳转，命中即用 `location.replace` 改道并清理或跳过剩余初始化，都不命中或条件不满足时保留原生会员页。LTX 改去标签页 `/tags?c7=390`；榜单改去非会员可访问的 `/advanced_search` 并带上脚本自有标记 `handleTop` / `handlePlayback`，由 `Top250ViewManager` 在该宿主页渲染榜单。皮肤开启时 `bindRankingClickGuard` 在捕获阶段分别通过 `onRankingLinkClick`（直接拦截 TOP250/热播榜点击）与 `documentElement` 捕获监听 `onPlansIntentClick`（于 Turbo Drive 处理前记录合法点击意图、并对无关或取消导航立即清除意图），关闭皮肤时由 `unbindRankingClickGuard` 完整解绑并清空残留意图。

## 备选方案

- **只在点击层拦截受限链接**：地址栏输入、新标签或中键打开、外部链接进入都不产生点击事件，仍会落到 `/plans`。点击拦截只作为皮肤开启下 SPA 导航的补充（`bindRankingClickGuard` 与 `LtxViewManager.initClickGuards`）。
- **三类都不命中时兜底跳热播榜**：用户主动打开的会员页和识别不出的来源都会被送进热播榜。

## 后果

- 会员身份只能从导航栏的徽章推断，识别失败的会员也会被改道；`javdb_is_vip` 是留给这种情况的手动覆盖。
- 防循环没有计数器，依赖两点：目标地址都不在 `/plans` 下；`replace` 之后新页面的来源判断不会再次命中，`consumePlansRedirectIntent` 在读取一次后立即删除意图标记，15 秒过期与非目标点击清除防止历史点击污染后续打开 `/plans`。
- 皮肤关闭时不对 `/plans` 做改道，也不绑定或保留排行榜及意图监听；`Top250ViewManager.hookNativePage` 接管 `/plans` 时同步校验 `reviewListInfinite` 与非会员门控。
