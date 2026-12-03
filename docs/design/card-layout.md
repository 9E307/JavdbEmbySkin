# 列表布局与卡片状态

本文只解释 `JavdbEmbySkin.user.js` 当前的卡片、列表与封面几何。编码规范仍是强制约束的唯一口径，浏览器检查负责验证；本文不把待补检查写成已通过。

## 一、卡牌倾斜的坐标系与 transform 分工

普通卡片由外层 `.item` 承载瀑布流 `translate3d` 或动态聚焦缩放，内层 `.box` 承载 JS 倾斜、`scale(1.05)` 和高光变量，不能让这两种位移/倾斜改写同一个 `transform`。
动态聚焦 `.item` 显式使用中心原点，普通 `.box` 使用默认中心原点；`TILT_MAX=12`，光标坐标为 `px/py` 时，`rx=(.5-py)*24`、`ry=(px-.5)*24`，即上方对应正 rotateX、右侧对应正 rotateY。
桌面聚焦/邻近缩放为 `1.28/.88`，窄屏为 `1.12/.99`；这些是布局参数，不与普通卡牌的 `1.05` 或小封面的 `2` 混用。
当前 `attachCard3D` 每次 `mousemove` 都读取 `.box.getBoundingClientRect()`，再写同一 `.box` 的 rotate/scale；该 BCR 是当前变换后的轴对齐包围盒，不是稳定的未变换布局矩形。
因此维护时需要守住的目标不变量是：**同一悬停会话、同一物理光标位置应得到相同角度和高光坐标**，不能由上一帧倾斜重新归一化；现有“能倾斜、位置不跳”的目检无法单独证明这一点。该具体缺口见 [#87](https://github.com/9E307/JavdbEmbySkin/issues/87)。
小封面是另一套算法：`attachCompactPoster3D` 使用左上原点，以 `offsetWidth/offsetHeight` 为未缩放尺寸，按 `HOVER_SCALE=2` 换算命中宽高；悬停时缓存 `rect.left/top` 与换算尺寸，坐标钳位到 `[0,1]`，`mouseleave` 清变换和缓存。
它的 `window.resize` 匿名监听只清空缓存，当前没有配套解绑；新建 poster 后的 `dataset.cpTilt` 只防同节点重复绑定，不能回收旧节点或其闭包，详情销毁、模式切换和关闭皮肤时都需要明确清理。具体缺口见 [#82](https://github.com/9E307/JavdbEmbySkin/issues/82)。

## 二、动态聚焦只保存现有状态契约

`attachDynamicFocus` 在事件发生时再解析网格与 `.item`，`ensureDynamicFocusGrid` 安装网格委托，`updateDynamicFocusGrid` 将当前项设为 `is-focus`、其余项设为 `is-near`，失焦时统一清空。
恢复链由网格 `mouseleave`、在开关判断前写入的 `dfPopup.item` 和全局 `mousemove` 巡检组成；网格重建后的旧卡不能作为唯一恢复依据。
本节不另立规则：继续引用 `DF-LAZY-RESOLVE`、`DF-HOVER-TRYCATCH`、`DF-BIND-ONCE`、`DF-ITEM-BEFORE-GATE`、`DF-PATROL-KEEP` 与 `TILT-BOX-LAYOUT-ITEM`，避免把同一约束改写成两种口径。

## 三、WaterfallEngine 的断点与真实测量

`metrics` 读取容器 `clientWidth`；普通列表的 `colBase` 来自 computed `--mz-col-w`，失败后依次尝试根元素内联变量、本地设置和 `220`，画廊全量则用 `200 * --gc-size`。`GAP=17.6`。
列数为 `clamp(round((clientWidth + GAP) / (colBase + GAP)), 1, 14)`，不是 `floor`；列宽为 `max(60, (clientWidth - GAP * (cols - 1)) / cols)`，改变公式会同时改变断点和实际卡宽。
`visibleItems` 只遍历直接子元素，排除 `.efav-sentinel`、`.is-filtered-out`、`hidden`、内联 `display:none`，以及 LTX 筛选中未命中的卡片；它没有用 computed display 识别任意 CSS 隐藏类。
布局保持三趟：先批量写卡片宽度，再一次读全部 `offsetHeight`，最后按当前最短列写 `translate3d` 与容器高度；高度不大于零的卡片清空自身位移并跳过。
`layout` 发现容器断开文档时注销；`clientWidth` 和 `clientHeight` **同时为零**时直接跳过，不把隐藏状态误排成最小列宽，卡牌 3D 倾斜也不会改变 `offsetHeight`。

## 四、refresh 与注销边界

| 变化 | 当前行为与维护边界 |
|---|---|
| `register(el)` | 建立强引用注册项、子树观察和捕获阶段图片监听，并安排一次 rAF；重复注册同一节点直接返回。 |
| 子树 `childList` | 自动 `schedule`；不观察 attributes，因此只改类、内联显隐或 CSS 变量不会靠它自动重排。 |
| 图片 `load` | 捕获图片加载并以 70ms 合并后 schedule，不能假设其他高度变化也有此触发。 |
| `window.resize` | 150ms 后置防抖后 refresh 全部注册容器。 |
| `document.fonts.ready` | 就绪后延时 80ms refresh 一次，处理字体造成的文字高度变化。 |
| 显式 `refresh()` | 共演展开、LTX 筛选、列宽或画廊尺寸变量、逐批追加后的增强、TOP250 内容补全、页签恢复显示等手动场景统一走 rAF，不是同步重排。 |
| 隐藏后重新显示 | 双零尺寸容器会跳过旧回调，所以显示后必须再次 refresh；切换页签的各个分支当前都显式调用。 |
| 销毁与复用 | 真正移除注册节点或其祖先前先 `unregisterTree`；复用同一注册容器只替换卡片要与销毁分开判断。现有清空路径并非全部符合旧规则的宽泛表述，不能宣称所有 call sites 已一致。 |
| 注销与 enabled | `unregister` 断开 observer、图片监听并取消计时器/rAF；`schedule` 在关闭态直接返回，已排程 `layout` 在关闭态注销当前容器，防止迟到回调写原生网格。 |

切出瀑布流和关闭皮肤还需要 `clearInline` 清掉 `.movie-list` 的卡宽、位移及列表高度；`.movie-list` 的清理不能先按刚切走的布局类过滤。
销毁规则的准确含义应是注册节点或其注册子树真正被销毁时注销；对仅复用容器替换内容的站点，应另外核对观察器是否仍然有效，不虚报泄漏或合规结论。

## 五、融合折叠缓存与状态流

`measureFusionMetrics` 只在非折叠态测量：`heroTop/infoTop` 转为文档绝对坐标，`poster.offsetHeight` 作为大封面高度；优先采用有效的 `infoTop`，否则回退到 `heroTop + bigH + 24`，再施加 `titleTop>=450`、`shift=max(300,titleTop-heroTop)`。这里没有读取图片 natural ratio。
`getFusionThreshold` 只在展开且 `fusionCachedTitleTop===0` 时测量；缓存非零便直接复用，缺省回退为 `max(500,80vh)` 及相应 shift。
```text
展开态 -- y > titleTop - 10 --> 写 --fusion-shift，进入 collapsed
collapsed -- y <= 30 --> 移除 collapsed 与 --fusion-shift
collapsed -- y < titleTop - 80 --> 移除 collapsed 与 --fusion-shift
collapsed 内 --> 禁止重新测量，只复用 titleTop/shift
```
封面 `load` 和窗口 `resize` 先按 collapsed 守卫决定能否重测及更新缓存，再调用 `fusionOnScroll` 重新评估当前 y；即使测量被跳过，缓存也不会因此无条件归零。它们不是强制复位展开态，新增的 collapsed/shift 仍按上面的状态转换决定。
折叠阈值与展开阈值之间形成滞回；添加折叠态时必须先写 shift，顶部守卫则不依赖缓存正确性。
当前显式清零 `fusionCachedTitleTop/fusionCachedShift` 只出现在 `detachFusionScroll`；已有监听时 `setupFusionScroll` 直接评估，`buildDetailRoot` 只重置图片监听标记，旧非零缓存可能被新 hero 复用。
因此“新详情 hero 必须先复位 collapsed/shift 和几何缓存，再从展开态重测”是需要补齐的预期，不是当前已实现的事实。这个缺口就是 [#81](https://github.com/9E307/JavdbEmbySkin/issues/81) 的缓存边界，不能用复用同套折叠逻辑来掩盖不同 hero 的几何差异。

## 六、全封面紧凑条、hero 重排与验证入口

`ensureCompactBar` 把 `#emby-compact-bar` 挂在 `body`，不属于 hero 子树；fixed 定位和 bar 自身 `translateY` 不撑文档高度，小封面 transform 也不参与文档流尺寸计算。
无参且无 hero 时它直接返回；内容只在 `bar.dataset.code` 与当前番号不同才重建，滚动中不能每帧重写 DOM。`compactMetrics` 无 hero 返回 `null`，`compactBarOnScroll` 随后原样返回，因此已有 `.show` 不会在这条分支被清除，离开详情页的 DOM 所有权需另行核对。
body 级 bar 不会随 hero 删除而自动隐藏或移除，小封面的 `window.resize` 监听也不会随 poster 删除而自动解绑；节点销毁、监听解绑与 mode detach 应作为一组所有权处理，而不是只隐藏 bar。路由可见性检查见 [#182](https://github.com/9E307/JavdbEmbySkin/issues/182)。
`arrangeHero` 负责在 hybrid 的 `.emby-action-panel` 与其他模式的 `.info` 内移动按钮组、荣誉卡；移动完成后才对按钮、荣誉卡和 chip 调用 `LiquidGlass.ensureApplied`，因此应保持先移动、后应用折射的顺序。

| 常见失效信号 | browser-checks 入口与仍缺证据 |
|---|---|
| 同一光标位置角度/高光随前一帧变化 | `TILT-01`、`TILT-03` 可做工况入口，`TILT-08` 补同点数值稳定性断言；缺陷跟踪见 #87。 |
| 小封面换页/开关后监听累积 | `TILT-06` 覆盖对齐与 resize，`TILT-07` 验证 window 监听清理；缺陷跟踪见 #82。 |
| 聚焦卡在旧焦点或重建后不恢复 | `DF-05`、`DF-06`，并结合 `DF-09` 验证关闭大图后缩放仍工作。 |
| 隐藏面板恢复、改类或变量后重叠 | `LAYOUT-04`～`LAYOUT-09` 验证工况，`LAYOUT-10` 补断点公式和 `--gc-size` 的数值对照。 |
| 融合换新 hero 后沿用旧折叠点 | `COVER-01`～`COVER-05`；`COVER-05` 已标记 #81。当前未实测，不能仅凭复用滚动监听 singleton 或静态审查宣称通过；修复实测通过后再复核对应 issue。 |
| 离开全封面详情页后旧紧凑条仍显示 | `COVER-06`、`COVER-08`、`COVER-10` 分别测滚动、切模式、关皮肤；`COVER-11` 验证站内离开详情页，跟踪见 #182。 |
