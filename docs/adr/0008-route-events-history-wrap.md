# 换页靠路由事件和一次性包装 history 发现，监听常驻且只比较 pathname 与 search

JAVDB 有 Turbo/Turbolinks 换页、页面脚本调用 `pushState` / `replaceState`、浏览器前进后退等不刷新页面的导航，脚本要自己识别换页并按新页面重建。脚本监听 `popstate`、`turbolinks:load`、`turbo:load`，并经 `window.__embyHistoryHooked` 守卫把 `history.pushState` / `replaceState` 包装一次；这些监听在页面生命周期内常驻，关闭皮肤也不解绑，因为被动采集、清单与收藏女优采集等皮肤关闭时仍运行的功能也要换页通知。换页判断只比较 `pathname + search`，灯箱和页签切换改写 hash 不算换页。

## 备选方案

- **定时轮询 `location`**：换页最多延迟一个轮询周期，而且整个会话都在后台空转。
- **关闭皮肤时解绑监听并还原 history**：皮肤关闭时仍运行的功能收不到换页通知；其他脚本可能已在外层再包装了一次 `history`，还原原函数会把它们一起拆掉。
- **比较完整 `href`**：打开灯箱或切换收藏夹页签都会被当成换页，整页重建并丢失详情页预览区。

## 后果

- 皮肤相关的重建只能在 `checkRouteChange` 内部按 `enabled` 分支处理，不能靠注册和注销监听来开关。
