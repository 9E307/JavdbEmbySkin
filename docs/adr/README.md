# ADR 文档索引

ADR（架构决策记录）只记录难以回退、缺乏背景会显得反常、且经过真实取舍的决策。写法与准入条件见 [AGENTS.md](../../AGENTS.md) 第八节。

局部机制、可调参数和易替换的实现技巧放在 [设计说明](../design/)；必须遵守的规则放在 [CODING_STANDARDS.md](../../CODING_STANDARDS.md)；模块入口与联动查 [代码地图](../agents/code-map.md)。

## 编号规则

- 编号按创建顺序分配，新增记录取现有最大编号加一。
- 删除文件、合并决策或将局部实现移入设计说明后，相应编号保留为空，**不把后续文件重新编号，也不复用空号**。
- 「ADR-0005」始终指同一个历史位置，不会因目录变化改指其他决策。查找决策先看下表的标题与链接，不按编号推断内容。
- 新增、合并、废弃或重新归类 ADR 时，同步更新本索引及相关规范、代码地图链接。

## 当前决策

| 决策 | 内容 |
|---|---|
| [ADR-0001](0001-single-file-no-build.md) | 主源码保持单文件零构建，GreasyFork 发布产物由 CI 自动切分。 |
| [ADR-0002](0002-ranking-cache-separate-db.md) | 榜单缓存存独立 IndexedDB 库，不写入收藏库。 |
| [ADR-0003](0003-liquid-glass-svg-displacement.md) | 液态玻璃用离线生成的 SVG 位移滤镜实现折射。 |
| [ADR-0004](0004-actress-profiles-via-wikipedia-api.md) | 女优资料以维基 API 为主，失败时回退条目 HTML。 |
| [ADR-0006](0006-childlist-observer-region-filter.md) | 只用一个观察 `childList` 的全局观察器，按区域过滤自身变化。 |
| [ADR-0007](0007-custom-meta-overlay.md) | 元数据纠错存差异层，展示时叠加，不改官方字段。 |
| [ADR-0008](0008-route-events-history-wrap.md) | 通过路由事件和一次性 history 包装发现换页。 |
| [ADR-0009](0009-credentials-in-gm-storage.md) | 凭据存油猴 GM 存储，不放 `localStorage`。 |
| [ADR-0011](0011-top250-web-session-first.md) | TOP250 先读网页会话，失败且有令牌时才走移动端接口。 |
| [ADR-0012](0012-plans-wall-early-redirect.md) | 非会员被 302 到 `/plans` 后由顶层守卫改道。 |
| [ADR-0013](0013-js-masonry-absolute-positioning.md) | 瀑布流用 JS 按最短列绝对定位卡片，不用 CSS columns。 |
| [ADR-0014](0014-element-level-no-referrer.md) | 防盗链只给图片元素设 `no-referrer`，不改文档级 Referrer Policy。 |
| [ADR-0016](0016-age-gate-cookie-instead-of-click.md) | 年龄确认预写 `over18` Cookie 并移除模态层，不点击确认链接。 |
| [ADR-0017](0017-skin-opt-in-strict-activation.md) | 皮肤默认关闭，存储值严格等于 `'1'` 才开启。 |
| [ADR-0018](0018-union-regex-multilingual-parsing.md) | 多语言页面用联合正则识别，不先判定页面语言。 |
| [ADR-0020](0020-tri-state-login-detection.md) | 登录态分已登录、未登录、未知；未知时写入和删除都取保守。 |
| [ADR-0022](0022-preview-sniff-on-click-only.md) | 剧照嗅探只在用户点击时发起。 |
| [ADR-0023](0023-relative-image-paths.md) | 收藏库只存图片路径，渲染时拼接当前图床。 |
| [ADR-0025](0025-merge-richness-base-protected-fields.md) | 合并导入先按丰富度选基底，再按字段规则回填用户资产。 |
| [ADR-0028](0028-short-preview-fetch-as-blob.md) | 短视频预览先下载成 Blob 再播放，MissAV 一路使用 `d.surrit.com` 与指定 Referer。 |
| [ADR-0033](0033-whatslink-query-on-click.md) | 磁力验车只在用户点击时查询当前一条磁力。 |
| [ADR-0034](0034-ltx-local-index-from-tag-list.md) | LTX 判定依赖从标签列表页增量爬取的本地索引。 |
| [ADR-0035](0035-two-layer-request-coalescing.md) | 网络调度分两层：GM 在途合并与备忘，以及 `gmHttp` 单飞与重试。 |
| [ADR-0036](0036-gallery-id-vid-and-stripped-src.md) | 预览画廊主键由影片 ID 和去域名的灯箱大图路径组成。 |
| [ADR-0037](0037-trailer-hls-via-gm-loader.md) | DMM HLS 预告用 hls.js 加 GM 自定义 loader 播放。 |
| [ADR-0038](0038-expose-fav-to-page-console.md) | `FAV`、`FAVUI` 暴露到页面 `window`，供控制台排查收藏库。 |
| [ADR-0039](0039-editable-site-templates.md) | 播放站与信息站使用可编辑模板表，预设按 id 合并回用户配置。 |
| [ADR-0040](0040-credential-inputs-text-with-css-mask.md) | 凭据输入框用 `type="text"` 加 CSS 掩码，不用 `type="password"`。 |
| [ADR-0041](0041-orphan-purge-exemptions.md) | 孤儿清洗只豁免纠错与备注；自动清洗只清纯孤儿，无清单标记仅手动清理。 |
| [ADR-0042](0042-fav-view-hides-native-layers.md) | 全屏视图隐藏原生节点隔离图层，面板保持透明。 |
| [ADR-0044](0044-hlsjs-runtime-from-jsdelivr.md) | hls.js 首次播放时按固定版本下载执行，接受未做完整性校验的风险。 |
| [ADR-0045](0045-javspyl-embed-public-page.md) | 嵌入 javspyl 公开网页作为最后一条预告线路。 |
| [ADR-0046](0046-sync-completeness-scope.md) | 只在已证实完整的覆盖范围内收敛，部分观察只做增量合并。 |

## 空号与内容去向

空号不等于缺少维护入口。原编号下适用的规则已归入规范或并入其他决策；易替换的局部机制则使用设计说明和代码注释。

| 空号 | 当前内容去向 |
|---|---|
| 0005 | 个人评分与 JAVDB 评分的规则归 `CODING_STANDARDS.md`；评分分桶与清理边界见 [sync.md](../design/sync.md)。 |
| 0010 | 四种封面模式与融合几何规则见代码地图「封面模式」及对应规范。 |
| 0015 | Rails CSRF 与 Referer 的决策并入 [ADR-0014](0014-element-level-no-referrer.md)。 |
| 0019 | 安全 DOM 插入属于可替换机制，见 [native-ui.md](../design/native-ui.md)。 |
| 0021 | 卡牌倾斜属于局部展示实现，见代码地图「卡牌倾斜」及对应规则。 |
| 0024 | 演员头像与资料相关决策集中在 [ADR-0004](0004-actress-profiles-via-wikipedia-api.md)，降级规则见规范。 |
| 0026 | 共享筛选外壳与独立数据域见 [native-ui.md](../design/native-ui.md) 的筛选浮窗一节。 |
| 0027 | 悬停大图指针与巡检机制见 [native-ui.md](../design/native-ui.md)。 |
| 0029 | 榜单数据源与改道决策分别见 [ADR-0011](0011-top250-web-session-first.md)、[ADR-0012](0012-plans-wall-early-redirect.md)。 |
| 0030 | 清单与标记的细粒度同步规则见规范；完整性决策见 [ADR-0046](0046-sync-completeness-scope.md) 和 [sync.md](../design/sync.md)。 |
| 0031 | 每周推荐的状态类适配见 [native-ui.md](../design/native-ui.md)。 |
| 0032 | 推广条的类名规则与文案启发式见 [native-ui.md](../design/native-ui.md)。 |
| 0043 | 灯箱实例 API 与 DOM 轮询回退见 [media-sources.md](../design/media-sources.md)。 |
