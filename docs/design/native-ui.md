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
`mousemove` 启动即绑定，`scroll` 首次创建气泡时绑定，各自用标志防止重复；目前关闭皮肤只移除节点和收起状态，并未解绑这两个监听。
因此监听常驻是关闭态清理规则与现有 issue 要处理的现状，不是已经完成的理想生命周期设计。

规则：[DF-POPUP-NO-POINTER、DF-ITEM-BEFORE-GATE、DF-PATROL-KEEP](../../CODING_STANDARDS.md#动态聚焦与悬停大图)、[TEARDOWN-REGISTER](../../CODING_STANDARDS.md#dom-与观察器)；验证：[动态聚焦与悬停大图](../agents/browser-checks.md#动态聚焦与悬停大图)。

## 三、原生区域：推荐显隐、推广识别与右侧取景

每周推荐不能沿用原生内联 `display:none` 判定可见性：皮肤的横栏网格规则以更高优先级覆盖它，会迫使原生已收起的区域展开。
`applyHomeRecMode` 改用 `emby-rec-rail`、`emby-rec-collapsed`、`emby-rec-hidden` 控制状态，只把原内联值保存在 `dataset.embyOrigDisplay` 供关闭皮肤时写回。
折叠偏好放在 `SET_KEYS.homeRecCollapsed`，不随推荐换期重置；期数信息只服务 NEW 角标。状态类是可替换的适配层，不是新的推荐数据模型。
官方 App 推广条先用带 `html.emby-skin` 作用域的类名规则处理，再由 `hideJavdbAds` 兼容无稳定类名、后插入的结构。
文案启发式要求「官方 App 加下载动作、推广描述或 App 链接之一」，或「App 链接加下载动作」，并限制候选文本长度，避免公告、评论或片名里的单个词导致整块内容被隐藏。
命中后只向文字增量很小的包裹层上溯，并在页面骨架、原生内容区和受保护皮肤容器前停下；新皮肤容器若漏登保护清单，仍存在误伤。
全文档候选遍历和文本读取是实际成本，故函数内节流并保留尾随扫描；它的观察器调用次序也服务于性能与覆盖范围，不能移成普通列表重建的附属步骤。
右侧取景共享的是素材事实：JAVDB 横版封套的右半通常是正面，竖版窗口若居中等比裁切，容易把封套书脊留在中央或切掉人物。
需要竖版裁切的网格、LTX 滑轨、详情页和紧凑条分别按自己的框体设置尺寸、`object-fit` 与右对齐，不共用一个假想的全局裁切函数；完整大图和悬停预览仍可展示未裁切封套。

规则：[REC-VISIBILITY-CLASSES、REC-COLLAPSE-GLOBAL、REC-SKIN-OFF-RESTORE](../../CODING_STANDARDS.md#每周推荐与手气不错)、[ADS-TWO-SIGNALS、ADS-CLIMB-BOUNDS、ADS-PROTECT-REGISTER](../../CODING_STANDARDS.md#官方-app-推广条拦截)；验证：[每周推荐与手气不错](../agents/browser-checks.md#每周推荐与手气不错)、[官方 App 推广条拦截](../agents/browser-checks.md#官方-app-推广条拦截)、[封面模式](../agents/browser-checks.md#封面模式)、[LTX 专区](../agents/browser-checks.md#ltx-专区)。

## 四、筛选浮窗：共享外壳不等于共享状态

收藏夹、画廊和 TOP250 复用 `openFilterModal` 的外壳，但分别读写 `state` / `state.filters`、`galleryFilter` 和 `Top250ViewManager` 的筛选状态，避免一次提交覆盖另一个视图。
维度选择与评分滑块先改深拷贝的 `tmp`，确定时才提交到当前数据域；显示与共演开关、最近发行等另有即时写回路径，不能把整个弹窗描述成所有控件统一撤销的事务。
`modalVids` 先按模式建立作品候选宇宙：收藏夹的清单范围与标记作品、画廊作品与收藏库元数据的 join，或 TOP250 缓存，再叠加各模式可用的备注、补全、想看／看过和金标开关。
`coactVids` 从同一候选宇宙筛出同时含全部已选演员的作品；共演开启后，`dimVidSource` 切换到这个交集，让所有维度的选项和计数同步收窄。
演员名比较使用 `normActorName`，是为了同一人物不因采集名后缀差异而离开交集，而不是为了改变存储名。
「只看有备注」的作品范围由 `workHasNote` 决定，作品自身或其演员、片商、系列有备注都可进入。
但实体维度不能让同片其他演员或实体搭便车：`computeDimOpts` 此时对演员、片商、系列调用 `tallyNotedEntities`，后者只枚举 `noteMap` 中确有内容的实体，再在当前 `dimVidSource` 里累计该实体自身命中的作品。
这样选项既保留有备注语义，计数也与当前候选及共演交集一致；共享外壳与计数函数是实现复用，不是三个领域永久合并的数据模型。

规则：[FILTER-DRAFT-COMMIT、FILTER-DOMAIN-CONSISTENT、FILTER-MODE-EXPLICIT-ARG、FILTER-VIDS-INIT、FILTER-RECOMPUTE-DIMS、FILTER-ACTOR-NORM](../../CODING_STANDARDS.md#筛选浮窗)；验证：[筛选浮窗](../agents/browser-checks.md#筛选浮窗)。

## 五、液态玻璃模糊分档：按界面任务分离背景

`updateScale` 同时设置折射和基础背景模糊；这里的分档服务的是画面分离与阅读场景，不是材质、光学或所有背景下可读性的保证。
普通控件使用默认轻模糊档，尽量保留背后内容的连续性，避免按钮和顶栏形成厚重遮罩。
`isTranslucentPanel` 当前只覆盖 `#emby-drawer` 与 `.jhs-qs-popover`，给抽屉和半透明浮层略强的背景分离，同时保持容器之间的联系。
`isHeavyPanel` 当前覆盖 `.emby-play-menu`、`.jhs-settings-dialog`、`#emby-settings-panel`、`.efav-modal`、`.efav-panel`、`.efav-scope-menu` 和 `.efav-lists-menu`，为重文字面板提供更强的阅读底色。
调整选择器分类即可改变视觉策略；它不需要独立 ADR，也不应把审美判断写成跨浏览器、跨背景的显示承诺。

规则：[LIQUIDGLASS-REGISTER-TARGET、LIQUIDGLASS-AMP-CLAMP](../../CODING_STANDARDS.md#视觉风格与液态玻璃)；验证：[视觉风格与液态玻璃](../agents/browser-checks.md#视觉风格与液态玻璃)。

## 六、维护边界与验证入口

本文解释局部机制，强制约束仍以 [CODING_STANDARDS](../../CODING_STANDARDS.md) 中对应规则 ID 为唯一口径，模块入口与联动继续查 [code-map](../agents/code-map.md)。
浏览器回归按 [browser-checks](../agents/browser-checks.md) 的「安全 DOM 插入」「动态聚焦与悬停大图」「官方 App 推广条拦截」「筛选浮窗」「每周推荐与手气不错」「封面模式」「视觉风格与液态玻璃」及「LTX 专区」执行。
已知缺陷、关闭态监听清理和后续行为变更仍在各自 issue 中记录与跟踪，不在这里复制问题清单，也不把现存实现固化成新决策。
