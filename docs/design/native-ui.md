# 原生 UI 局部实现说明

本文保留若干围绕 JAVDB 原生结构、动态卡片和浮层的局部实现知识，供改代码时定位约束。
这些技巧都可以随上游结构或实现替换，不是需要分别设立永久 ADR 的架构承诺；仍以当前脚本和编码规范为准。

## 一、原生容器插入：先恢复直接子节点关系

`querySelector` 找到的可能是目标容器内任意深度的后代，而 `insertBefore` 的参考节点必须是父容器的直接子节点。
`resolveDirectChildAnchor` 因而沿祖先链上溯到目标父容器，`safeInsertBefore` 再执行插入，避免包装层变化触发 `NotFoundError` 并中断后续增强。
对深层参考节点调用 `before()` 或 `insertAdjacentElement('beforebegin')` 虽能避开这个异常，却只会在它当前父级中成为兄弟节点。
例如标签栏会进入包着 `.tabs` 的 `.main-tabs-wrap`；全屏视图隐藏该包装层时，标签栏也随原生样式一起消失。
回退顺序是主参考节点、备用参考节点、最后 `appendChild`，每级都吞掉异常，优先保住标签栏、面板和推荐条的挂载。
代价是最终可能只剩容器末尾的错误位置，也没有异常日志或直接失败信号，通常要到页面巡检时才会发现。
这是防御性插入 helper 的取舍，不要求原生插入场景永远沿用这组回退。

规则：[SAFE-INSERT](../../CODING_STANDARDS.md#dom-与观察器)；验证：[安全 DOM 插入](../agents/browser-checks.md#安全-dom-插入)。

## 二、悬停大图与动态聚焦：气泡不接管指针

`#emby-df-preview` 与 `#emby-df-scrim` 保持 `pointer-events: none`，否则气泡盖住光标会诱发卡片离开、气泡收起、重新进入的闪烁，遮罩还会截获点击和滚轮。
收藏夹筛选、排序会重建网格，旧卡片的 `mouseleave` 不可作为唯一收起依据；`dfBindMouse` 的全局 `mousemove` 负责跟踪当前卡片，并在越界时经 `dfPopupHide` 收起气泡、清理计时与视频、收回动态聚焦。
窗口捕获阶段的 `scroll` 同样调用收起，因为气泡按视口 `fixed` 定位，滚动后继续保留会与触发它的卡片错位。
`dfHoverStart` 在大图开关判断前先记录 `dfPopup.item`，使仅关闭大图时巡检仍能承接动态聚焦的恢复。
`mousemove` 在开启态绑定，`scroll` 首次创建气泡时绑定，各自以 `dfPopup.mouseBound`、`dfPopup.scrollBound` 防止重复；关闭皮肤时 `removeEmbyDOM` 调用 `dfUnbindGlobalListeners()` 解绑两项监听并清零状态，再开启时由 `dfBindMouse()` 与 `ensureDfPreview()` 按需重新绑定，避免关闭态后台残留事件。
因此监听随皮肤启用、随 `removeEmbyDOM` 解绑，保证动态聚焦与气泡只在皮肤开启期间生效。

规则：[DF-POPUP-NO-POINTER、DF-ITEM-BEFORE-GATE、DF-PATROL-KEEP](../../CODING_STANDARDS.md#动态聚焦与悬停大图)、[TEARDOWN-REGISTER](../../CODING_STANDARDS.md#dom-与观察器)；验证：[动态聚焦与悬停大图](../agents/browser-checks.md#动态聚焦与悬停大图)。

## 三、原生区域：推荐显隐、推广识别与右侧取景

每周推荐不能沿用原生内联 `display:none` 判定可见性：皮肤的横栏网格规则以更高优先级覆盖它，会迫使原生已收起的区域展开。
`applyHomeRecMode` 改用 `emby-rec-rail`、`emby-rec-collapsed`、`emby-rec-hidden` 控制状态，只把原内联值保存在 `dataset.embyOrigDisplay` 供关闭皮肤时写回。
折叠偏好放在 `SET_KEYS.homeRecCollapsed`，不随推荐换期重置；期数信息只服务 NEW 角标。状态类是可替换的适配层，不是新的推荐数据模型。
官方 App 推广条先用带 `html.emby-skin` 作用域的词边界类名规则（`[class^="..."]` / `[class*=" ..."]`，避免子串误伤如 `head-banner`、`emoji-*`）处理，再由 `hideJavdbAds(roots)` 兼容无稳定类名、后插入的结构。
文案启发式要求「官方 App 加下载动作、推广描述或 App 链接之一」，或「App 链接加下载动作」，并限制候选文本长度，避免公告、评论或片名里的单个词导致整块内容被隐藏。
命中后只向文字增量很小的包裹层上溯，并在页面骨架、原生内容区和受保护皮肤容器前停下；`PROTECT_AD_ANCESTOR_SEL` 与 `PROTECT_AD_DESCENDANT_SEL` 直接由 `SKIN_CHROME_SEL` 派生，新增皮肤容器只需维护 `SKIN_CHROME_SEL` 单一真相源。
为避免无限滚动和 DOM 变动重复全页遍历，`observeMutations` 仅将非皮肤 chrome 的新增元素根传入 `hideJavdbAds(addedRoots)` 做局部子树扫描（节流窗内聚合队列不丢节点），全页文本启发式扫描按路由键每页至多执行一次并跳过受保护大子树与受节点预算约束；函数内保留 250ms 尾随扫描，其观察器调用次序仍留在 `allInsideSkinChrome` 与 `hasRelevantPageMutation` 之间。
右侧取景共享的是素材事实：JAVDB 横版封套的右半通常是正面，竖版窗口若居中等比裁切，容易把封套书脊留在中央或切掉人物。
需要竖版裁切的网格、LTX 滑轨、详情页和紧凑条分别按自己的框体设置尺寸、`object-fit` 与右对齐，不共用一个假想的全局裁切函数；完整大图和悬停预览仍可展示未裁切封套。

规则：[REC-VISIBILITY-CLASSES、REC-COLLAPSE-GLOBAL、REC-SKIN-OFF-RESTORE](../../CODING_STANDARDS.md#每周推荐与手气不错)、[ADS-TWO-SIGNALS、ADS-CLIMB-BOUNDS、ADS-PROTECT-REGISTER、ADS-TOKEN-BOUNDARY-SEL](../../CODING_STANDARDS.md#官方-app-推广条拦截)；验证：[每周推荐与手气不错](../agents/browser-checks.md#每周推荐与手气不错)、[官方 App 推广条拦截](../agents/browser-checks.md#官方-app-推广条拦截)、[封面模式](../agents/browser-checks.md#封面模式)、[LTX 专区](../agents/browser-checks.md#ltx-专区)。

## 四、筛选浮窗：共享外壳不等于共享状态

收藏夹、画廊和 TOP250 复用 `openFilterModal` 的外壳，但分别读写 `state` / `state.filters`、`galleryFilter` 和 `Top250ViewManager` 的筛选状态，避免一次提交覆盖另一个视图。
维度选择、评分滑块以及多值维度严格交集（演员共演/类别严格/金标同入）与头像/尺寸/常浏览排序/隐藏男优/金标/状态开关均写入弹窗局部草稿，确定时才提交到当前数据域（取消或关闭弹窗不污染原状态）；最近发行快捷按钮仍为点选即时生效。
所有维度均创建区块并按当前可渲染列表动态切换显隐；候选收窄后若已有选中值不在当前 `opts` 中，会在维度列表顶部以 `0` 计数虚线项（`.efav-opt-zero`）保留，供用户直接点击取消。
`modalVids` 先按模式建立作品候选宇宙：收藏夹的清单范围（未选白名单时再经 `isHiddenByLists` 排除所属清单全部被屏蔽的作品；统计中心不应用此屏蔽）、标记作品、画廊作品与收藏库元数据的 join，或 TOP250 缓存，再叠加各模式可用的备注、补全、想看／看过和金标开关。
`strictIntersectVids` 从同一候选宇宙依次叠加已开启且非空的多值维度交集约束（演员共演、类别严格、金标同入）；任一严格约束生效时，`dimVidSource` 切换到这个交集，让所有维度的选项和计数同步收窄。
演员名比较使用 `normActorName`，是为了同一人物不因采集名后缀差异而离开交集，而不是为了改变存储名。
「只看有备注」的作品范围由 `workHasNote` 决定，作品自身或其番号系列、导演、演员、片商、系列有备注都可进入。
但实体维度不能让同片其他演员或实体搭便车：`computeDimOpts` 此时对演员、导演、片商、系列调用 `tallyNotedEntities`，后者只枚举 `noteMap` 中确有内容的实体，再在当前 `dimVidSource` 里累计该实体自身命中的作品。
这样选项既保留有备注语义，计数也与当前候选及严格交集一致；共享外壳与计数函数是实现复用，不是三个领域永久合并的数据模型。

规则：[FILTER-DRAFT-COMMIT、FILTER-DOMAIN-CONSISTENT、FILTER-MODE-EXPLICIT-ARG、FILTER-VIDS-INIT、FILTER-RECOMPUTE-DIMS、FILTER-ACTOR-NORM](../../CODING_STANDARDS.md#筛选浮窗)；验证：[筛选浮窗](../agents/browser-checks.md#筛选浮窗)。

## 五、已入清单卡片角标、筛选组合、演员关联与关注聚合

- **已入清单卡片角标（`FavCardBadgeManager`）**：只标记已存入至少一个清单（`listIds.length > 0`）的作品，不标记仅想看/看过、仅纠错或仅备注的记录。首次启用时以单次 `dbAllMovies()` + `dbAllLists()` 在内存中建立大写番号索引（`buildFavListIndex`），后续渲染只做 O(1) 同步查表；单番号 `emby-fav-changed` 经局部 `dbGetMovie` 增量修补，清单变动、批量导入或跨标签广播按防抖重建，`clearAll()` 触发 `reset()`。非收藏夹卡片（跳过 `#emby-favorites-panel`）命中时在 `.cover` / `.rail-cover` 挂加强描边 SVG 红心书签 `.emby-fav-ribbon`（单调唯一渐变 `id` 防重复失效），并在卡片根元素加 `.emby-in-list` 直接在 `.box` / `.jhs-ltx-rail-card` 背景绘制左侧 `3px` 硬边玫红竖条 + 120% 浓度玫粉极光横向柔隐渐变与封面下沿 `1px` 柔粉微光线（零新增包裹 DOM，完整保留标题 `:visited` 紫/白字色，动态聚焦模式下隐藏封面底边线以保持无缝宫格）；启用 `quickStatusPreview` 时卡片 `.box` 同步标记 `.has-csb`，悬停期间缎带书签淡出让位给右上角剧照嗅探按钮；悬停大图在非收藏夹卡片上同步展示 `.dfp-inlist` 所属清单提示。
- **筛选组合（`fav_filter_presets`）**：保存在 IndexedDB `meta` 键 `fav_filter_presets`（结构 `{ version: 1, items }`，每条含 `id`、`name`、`domain`、`pinned`、`createdAt`、`updatedAt`、`payload`），当前域为 `'fav'`，为后续画廊/TOP250 留扩展位。`payload.filters` 含 `codePrefixes`（番号系列）。工具栏「筛选」旁提供「快捷组合 ▾」下拉菜单（支持键盘方向键与 `Esc` 归还焦点），并可将任意组合置顶至 `.efav-pinned-presets` 一键切换条（点击已激活项即取消应用）。保存入口包括下拉菜单顶部、筛选浮窗底部「保存为组合」（读取弹窗草稿而不污染主状态）与条件胶囊行「保存组合」。保存/编辑弹窗 `#efav-preset-mask` 提供两个可选范围勾选（清单范围与屏蔽清单、排序与搜索词）及实时预览文案，并要求遮罩点击的按下与抬起都落在遮罩本身才关闭。变更经 `BroadcastChannel` 的 `preset` 类型同步同源标签页。
- **演员关联（`ActorLinkManager`）**：保存在 IndexedDB `meta.actor_links`，以并查集维护传递闭包等价组（`{A,B}` 与 `{B,C}` 自动合并为 `{A,B,C}`，拆解至仅剩 1 人时自动移除分组）。在演员主页（`/actors/{slug}`）提供 `#emby-actor-link-btn` 与 `.emby-actor-link-bar` 关联跳转胶囊，点击打开 `#emby-actor-link-mask`（支持站内搜索与粘贴 `/actors/{slug}` 链接/ID）；在详情页演员悬浮卡 `#emby-note-tip` 展示 `.ap-links-box` 快捷跳转。筛选浮窗、收藏夹、画廊与 TOP250 经 `ActorLinkManager.matchMovieActors` 同时按演员 `slug` 与归一化名称做等价类匹配（配合 `buildActorNameSlugMap` 处理译名不一致或粘贴 ID 直连），共演模式下选入同组多个马甲时按等价类去重且保持同组马甲可见。变更经 `BroadcastChannel` 的 `actorLink` 类型与 `emby-actor-links-changed` 事件同步。
- **五类实体关注聚合（`FavoriteEntityManager`）与片商 LOGO（`MakerLogoService`）**：在顶部保持 5 个主导航标签不变，于收藏夹工具栏新增 `#efav-following-btn`（「♥ 我的关注」，有未读增量时显示 `+N` 角标）打开 `#efav-following-mask` 聚合面板（五类分类标签、性别三段滑块 `全部/女优/男优`、搜索、子筛选 `全部/有新片/本地已有/仅看未入库/仅有备注`、排序、每批 60 张分批渲染、`全部已读` 与全量同步）。演员卡采用左侧全高人像 + 右侧档案/备注/操作分栏，复用 `ActressService` 本地缓存并在可视区以 1200ms 串行低频补全未缓存非男优资料（就地更新单卡）；片商卡接入 `MakerLogoService` 三级图标（自定义 `meta.maker_custom_logos_v1` → 内置主流大厂映射 → Wikidata `P154`/`P856` 匿名缓存 → 渐变字标），点击片商图标可打开 `#efav-maker-logo-mask` 编辑自定义 `http(s)` 链接。筛选浮窗新增 `番号系列`（`codePrefixes`）维度、已关注实体红心高亮（`.efav-opt.is-fav` / `.efav-opt-heart`）以及「♥ 仅看已关注」「已关注置顶」开关。变更经 `BroadcastChannel` 的 `favEntities` / `makerLogo` 类型与对应自定义事件同步。
- **卡片显示大小滑块、隐藏清单提示与详情页多语言输出**：收藏夹工具栏不再放置封面大小滑块，统一移至顶部快捷设置浮层「外观微调」第一行（`#qs-card-size`，与完整设置 `#full-card-size` 经 `applyCardDisplaySize` 联动，同步 `--e-card-w` / `--mz-col-w` / `--df-col-w` 并刷新瀑布流）。清单屏蔽状态仅保留顶部「全部清单（隐N）」徽标提示，不再向底部条件胶囊行插入 `不显示:` 胶囊，也不单独触发底部「保存组合」按钮。详情页展示文案经 `detectDetailUiLocale` / `getDetailUiText` 优先取原生 `.panel-block strong` 并回退简中 / 繁中 / 英文三语字典，英文模式下放宽 `.em-k` 列宽。
- **弹层层级栈**：统一保持 `.efav-modal-mask`（`2147483200`）< `#efav-preset-mask`（`2147483210`）< `#emby-actor-link-mask`（`2147483215`）< `#efav-maker-logo-mask`（`2147483218`）< `#emby-note-mask`（`2147483220`），保证在筛选浮窗或关注面板内打开自定义片商 LOGO 与编辑备注弹窗时不会被遮挡；`#emby-actor-link-mask`、`#efav-following-mask` 与 `#efav-maker-logo-mask` 均采用 `role="dialog"`、`aria-modal="true"`、`aria-labelledby`、`Escape` 关闭以及按下/抬起同在遮罩才关闭的防误触机制，并登记于 `SKIN_CHROME_SEL` 与 `removeEmbyDOM`。

## 六、液态玻璃专项说明

折射几何、位移图采样、参数换算、样式最终写入点、嵌套 backdrop root、实例生命周期和性能验证集中在 [liquid-glass.md](liquid-glass.md)。本文不保留另一份模糊分档表；液态玻璃的目标选择、光影与文字可读性调整以该专项说明为按需阅读入口。

## 七、维护边界、关闭态复原与验证入口

- **关闭态零原生 DOM 改动**：`enabled` 为假时仅注入切换开关（`#javdb-emby-toggle` 与 `#javdb-emby-toggle-css`），所有界面增强、字体与样式注入、拦截墙改道及键盘/鼠标巡检均不介入原生页面，仅保留不改写原生 DOM 的后台采集钩子（[ADR-0017](../adr/0017-skin-opt-in-strict-activation.md)）。
- **运行时关闭全量卸载**：`removeEmbyDOM` 统一回收 `clearDelayedSkinTimers`、`dfUnbindGlobalListeners`、`unbindRankingClickGuard`、`ReviewListInfiniteManager.teardown`、`LtxViewManager.teardown`、`WhatslinkVerifier.close`、`DetailVideoPreview.destroy`、`FAVUI.teardownGalleryCollect`、`Top250ViewManager.unmount`、`InfiniteScrollManager.stop`、4 个 `#emby-font-*` 节点与全部皮肤面板/弹层，确保重复开关不累积监听与节点。
- **无限滚动同标签页返回原地恢复（`InfiniteScrollSnapshot`）**：与可选的 `listOpenNewTab`（新标签页打开，面向多标签用户）并存，互不冲突。`loadNext()` 在 `ensureImageNoReferrer` 与增强改写之前采样原始 `.item` / `.pagination` HTML，避开无水印封面会话级 `blob:` URL；快照体（`jhs_inf_snap_v1_*`）与高频视口锚点（`jhs_inf_pos_v1_*`）分离存放在 `sessionStorage`（30 分钟 TTL、最多 3 路由、单路由 1.4MB / 总预算 2.0MB LRU 驱逐，超限时截断并锁定 `snapshotCapped` 保持 `itemsHtml` 与 `nextUrl` 一致）。恢复前经严格白名单 DOM 清洗并跳过服务端首屏已存在的重复卡片；仅在 `back_forward`、`popstate` 或 `turbolinks/turbo:visit` 的 `action === 'restore'` 返回时还原，正向跳转或刷新清空旧快照。瀑布流下为避开 `.emby-masonry .item` 的 250ms `transform` 过渡导致 `getBoundingClientRect()` 读到过渡起点，`WaterfallEngine.layoutNow` 临时附加 `.emby-masonry-instant` 抑制过渡并强制提交最终计算样式后再移除，`computeRestoreTargetY` 在瀑布流下亦直接解析 `item.style.transform` 目标 `translate3d` 纵坐标；随后用临时 `ResizeObserver`（2500ms 硬超时、任一用户主动滚动/点击/键盘操作即刻撤销）抵消异步滑轨与图片回排引发的位移；`stop()` 统一解绑全部监听并还原 `history.scrollRestoration`。
- **已知运行时关闭例外（#72）**：关闭皮肤前已由 `InfiniteScrollManager` 追加进原生 `.movie-list` 的跨页卡片及替换后的分页条保持留在原生 DOM 直到刷新或换页，关闭时只经 `InfiniteScrollManager.stop()` 立即停止在途与后续加载。
- 约束仍以 [CODING_STANDARDS](../../CODING_STANDARDS.md) 中对应规则 ID 为唯一口径，模块入口与联动见 [code-map](../agents/code-map.md)；浏览器回归按 [browser-checks](../agents/browser-checks.md) 执行。
