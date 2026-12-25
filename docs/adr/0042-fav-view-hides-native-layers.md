# 全屏视图靠隐藏原生节点与不透明面板底色隔离图层

收藏夹、手气不错、预览画廊、TOP250 是固定定位的全屏面板，必须完整隔离来自首页、详情页或其他原生路由的底层节点。四张全屏面板统一使用不透明底色（`var(--e-bg, #14161c)` 或收藏夹就绪态 `#1a1a1a`）承载内部 `z-index: 0` 的 `.efav-bg` 随机虚化海报墙，顶栏与面板内浮层在毛玻璃和液态玻璃风格下模糊或折射面板自身内容；同时 `switchTab` 给 `<html>` 加 `emby-fav-view`，皮肤 CSS 在这个类下隐藏原生顶栏、公告、分类栏、推荐区、列表、分页，以及详情页结构（`#emby-detail-root`、`#emby-detail-bg`、`#emby-detail-scrim`、`#emby-compact-bar`、`.video-detail`）和底部/浮动节点（`#footer`、`.float-buttons`、`#jhs-infinite-loader`），再为面板内复用的 `.movie-list`、`.tabs`、`.toolbar` 加带 ID 的例外。

## 备选方案

- **让 `#emby-lucky-panel` 在毛玻璃/液态玻璃下保持 `background: transparent`**：从详情页或任意原生路由切入时，面板自身背景透明会把底层页面结构直接穿透到面板底部，造成视觉错乱。

## 后果

- JAVDB 新增一种原生顶部、列表或详情页节点时，要把它加进 `emby-fav-view` 的隐藏列表，防止从面板后方穿透或产生多余合成层开销。
- 四张全屏面板的 `background` 必须保持不透明，不再在毛玻璃或液态玻璃风格下把面板自身设为 `transparent`。
