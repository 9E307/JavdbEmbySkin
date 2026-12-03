# 液态玻璃：渲染契约与维护边界

本文还原 `LiquidGlass` 的当前实现，重点是调整时哪一层最终生效、哪些输入具有隐含分支，以及哪些边界尚未被代码保证。
强制规则仍以 [CODING_STANDARDS](../../CODING_STANDARDS.md#视觉风格与液态玻璃) 中的 `LIQUIDGLASS-*` 条目为准；架构决策见 [ADR-0003](../adr/0003-liquid-glass-svg-displacement.md)。

## 一、渲染链与最终写入点

`applyStyleTheme('liquid')` 先读 `SET_KEYS.liquidAmp` 调用 `setAmp`，再调用 `apply`；后者先 `clear`，再为 `document.querySelectorAll(TARGETS)` 的在页节点逐个 `makeEntry`。
每个 `makeEntry` 都创建一个挂在 `body` 下的独立 SVG、一个随机 `lg-*` 滤镜 ID、一份 `feImage` / `feDisplacementMap`、一个 Canvas 和一条 `registry` 记录。
主写入顺序是：`makeEntry` → `buildMap` → `updateScale`；新增节点的观察器回调和业务模块的 `ensureApplied` 也汇入同一条链。
`buildMap` 只生成与元素几何有关的位移图，不读取海报或页面背景像素；图经 Data URI 写入 `feImage`，折射强度写入 `feDisp.scale`。
`updateScale` 最后用 `important` 内联写入 `backdrop-filter` 与 `-webkit-backdrop-filter`，完整字符串为 `url(#filterId)`、分档 `blur`、`brightness(1.04)` 和计算后的 `saturate`。
因此，样式表中的底色、边框、`box-shadow`、`::before` / `::after` 高光及文字阴影仍由 CSS 负责；已注册元素的 `backdrop-filter` 则以这条内联字符串为最后直接写入值。
`onScrollInvalidate` 不修改 CSS 文件，而是对顶栏及显示中的紧凑条再次写入同一对内联属性，可能覆盖 `updateScale` 刚写入的饱和度；仅缺 W/H 的条目会在此路径补建位移图。
未登记的遮罩、搜索区域等仍可保持 CSS-only 的模糊；“有液态底色”与“有专属 SVG 折射滤镜”不是同一件事。
排查“改 CSS 没效果”时，先检查元素是否命中 `TARGETS`、是否已有内联 `url(#lg-`、对应 `filterId` 指向哪份 SVG，再看样式表层叠。

## 二、几何与采样契约

`buildMap` 以宿主中心为坐标原点：优先读取 `offsetWidth` / `offsetHeight`，其为零时回退到 `getBoundingClientRect()`，再取非负 `Math.round` 整数 `W` / `H`。
这两个值是 CSS 布局尺寸，不乘 `devicePixelRatio`；任一不大于 10 时直接返回 `false`，此分支不会销毁已有条目或清空旧图。
`roundedBoxSDF(x, y, hw, hh, r)` 使用半宽 `hw=W/2`、半高 `hh=H/2`，盒内距离为负、边界为零。
`getNormal` 以 `eps=0.5` 对 SDF 做 X/Y 中心差分并归一化；它比逐点猜方向更适合圆角，但它仍是当前采样网格上的数值近似。
圆角只从 `getComputedStyle(el).borderTopLeftRadius` 取 `parseFloat`，再以半短边限幅，并用于全部四角。
非对称圆角、水平/垂直半径不同的椭圆圆角不会被这一标量完整表达；调整几何前必须用实际 DOM 验证，不能把左上圆角当作全局圆角契约。
倒角分类使用 `isLarge = W > 180 || H > 180`；大尺寸条目的 `bevel` 为半短边乘 0.12 后钳到 16～28，其余为半短边乘 0.35 后钳到 6～14。
Canvas 初始化为中性 RGBA `(128,128,0,255)`；仅当距离 `d` 落在 `[-bevel,0]` 时计算 `t=(d+bevel)/bevel` 与 `smoothstep=t*t*(3-2*t)`。
倒角带内 R/G 写入 `-normal * smoothstep`，映射并取整到 0～255；B 始终为 0，Alpha 始终为 255，`feDisp` 分别以 R/G 作为 X/Y 通道。
采样宽为 `max(16,min(W>400?512:240,round(W*0.5)))`，采样高为 `max(16,min(240,round(H*0.5)))`，所以生成的是可缩放 raster，不是按物理像素逐点构建。
成功后 `filter`、`feImage`、`feDisp` 的 `x/y/width/height` 都写为 `0/0/W/H`，`feImage.preserveAspectRatio` 为 `none`；这些属性应与同一轮的整数尺寸一起调整，不能只改 Canvas。

## 三、参数与旧值契约

`SET_KEYS.liquidAmp` 对应存储键 `javdbEmbyLiquidAmp`。设置滑块缺省显示 50；`applyStyleTheme` 在键不存在时也传入 50，内部变量声明的缺省 `liquidAmp` 则是 0.22。
空值、空字符串或不可解析输入直接保留原内部值。其余输入先看下一行的旧内部值分支；未命中且 `n>0` 才走百分比路径 `clamp((n/100)*0.44,0,0.44)`，`n<=0` 则把内部 amp 设为零。
旧内部值兼容分支不是“凡小数都当百分比”，而是字符串含 `.` 且 `n<=0.6` 时直接作为内部 amp，再钳到 `[0,0.44]`。
所以 `"0.3"` 表示内部 0.3，而 `"30"` 表示内部 0.132；同步滑块时前者换算为约 68%，后者仍为 30%。
同理，`"0.5"` 走旧内部值分支并被钳到 0.44；`"1.0"` 虽含小数点，却因 `n>0.6` 走 1% 的百分比分支。不能仅凭字符串是否含小数点判断语义。
`updateScale` 的分类不同：`W>180 && H>100` 才是面板，使用 `round(12+liquidAmp*65)`；其余使用 `round(6+liquidAmp*35)`。它不等于 `buildMap` 的 `W>180 || H>180` 采样分类。
面板最终值为 `min(panelBaseScale,max(12,min(W/2,H/2)*0.65))`，普通元素为 `min(btnBaseScale,max(6,min(W/2,H/2)*0.95))`；最后以 `toFixed(1)` 写入 `scale`。
基础值先经 `Math.round`，随后又受半短边上下限约束，因此相邻滑块值可产生相同字符串，形成平台区；不能据此认定滑块失效。
0% 只使内部 amp 为零，普通与面板基础值仍为 6 / 12，不是关闭位移；是否修改这一行为属于独立行为变更，不在几何微调中顺带处理。

## 四、实例身份与生命周期

| 事件 | 当前行为与维护边界 |
|---|---|
| 创建 | `apply`、新增节点观察器或业务调用 `ensureApplied` 进入 `makeEntry`；SVG 与 registry 先建立，`buildMap` 失败后若 W/H 仍为零，还会在下一帧重试一次。 |
| 同一宿主再次命中 | `ensureApplied` 仅以 `e.el === el` 去重；直接反复调用公开的 `makeEntry` 没有这层去重。 |
| 尺寸变化 | 已有身份仅在取整后的 W/H 均大于 10 且有变化时重建。观察器的 class/style 回调与 150ms resize 防抖都走这一原则，避免内联 style 反向触发无限重建。 |
| 宿主被移除 | 观察器没有 removedNodes 清理逻辑，registry 仍强引用宿主，独立 SVG 也不会随宿主自动移除；这是实际资源累积边界。 |
| 列表或详情局部重建 | 新宿主会得到新身份与新 SVG；被替换的旧宿主不等于已注销。保留原节点可去重，替换节点不能复用旧 entry。 |
| 全量 `applySettings` | 末尾固定调用 `applyStyleTheme`，液态风格下继而 `apply`：先清全部条目，再为所有命中目标重建，不要求本次设置与玻璃有关。 |
| 切出液态风格 | `applyStyleTheme` 显式调用 `clear`：断开观察器、取消滚动工作、删除条目 SVG、清内联滤镜并清空 registry。宿主 DOM 被移除不会自行触发它。 |
| 关闭皮肤 | `removeEmbyDOM` 先显式 `clear` 再移除注入节点。IIFE 注册的 window scroll/resize 监听没有解绑，只在非液态 class 下提前返回。 |

运行时嵌套身份排除只有 `el.closest('.emby-topnav')` 这一特判；样式表另有少数具体容器的 `backdrop-filter:none`，但 `makeEntry` 和 `ensureApplied` 都没有通用的“祖先是否也是折射目标”检查。
例如 `.efav-lists-menu` 可被直接插入 `.efav-modal`，两者又都在 `TARGETS`，当前会各建一份滤镜。
`LIQUIDGLASS-NO-NESTED` 是修改时必须满足的约束，不是已普遍落实的运行时保证；这项缺口登记为 [#180](https://github.com/9E307/JavdbEmbySkin/issues/180)。后续修复须同步注册入口与 CSS，并以真实嵌套界面验证，不能宣称现有结构天然正确。

## 五、样式归属与滚动序列

`updateScale` 的普通档对未列入特殊选择器的目标写 `blur(0.25px)`，用于保留背景连续性；`isTranslucentPanel` 仅含 `#emby-drawer`、`.jhs-qs-popover`，写 `blur(1.6px)` 以加强背景分离。
`isHeavyPanel` 当前覆盖 `.emby-play-menu`、`.jhs-settings-dialog`、`#emby-settings-panel`、`.efav-modal`、`.efav-panel`、`.efav-scope-menu` 和 `.efav-lists-menu`，写 `blur(14px)` 服务重文字场景。三档是背景处理目的，不是所有海报、主题和浏览器下的可读性保证。
这些内联值会覆盖样式表里同类基础 blur/saturate；静态渐变底色、半透明衬底、inset 高光、顶部亮条和局部高对比 `text-shadow` 不会被它替代。
特别是 `.jhs-item-name`、`.jhs-item-desc`、`.jhs-qs-*` 等文本阴影只作用于既有选择器，不能外推为全局文字对比度机制。
滚动事件先重置 120ms 停止计时器，再用单个 `requestAnimationFrame` 合帧；回调内部另有 50ms 门槛，只遍历 registry 并处理 `#emby-topbar` 与带 `show` 的 `#emby-compact-bar`。
若条目尚无 W/H，该路径会补 `buildMap`；否则只重写内联滤镜，正常滚动不会为所有目标重建位移图。
其中的 tick 来自 `Date.now()%2`，最终只有 `saturate(1.0800)` 与 `saturate(1.0805)` 两态；时间奇偶可能重复，rAF 与 50ms 门槛也会跳过写入，所以“每帧字符串必变”并不成立。
停止后仅 topbar 在 120ms 计时器里回到 `saturate(1.08)`；compactbar 没有对应复原，会保留最后一次滚动写入值。此序列是当前规避合成缓存的拓扑，不应改写成理想化的统一状态机。

## 六、兼容边界与成本分工

当前验证目标是 Chromium 中 `backdrop-filter` 引用 SVG 位移滤镜的渲染；普通 `blur()` 可用不能证明 SVG 引用可用，Firefox / Safari 的此类支持不能作保证。
代码没有能力检测和自动 fallback；非 Chromium 下也不能宣称会自动退回已经验证的纯 CSS 液态效果，相关覆盖见 [#63](https://github.com/9E307/JavdbEmbySkin/issues/63)。
滤镜通过本 document 的 `#filterId` 引用挂到 `body` 的 SVG。普通 iframe 有独立 document，不能共享父文档这些定义；把宿主或 SVG 跨 document 搬移前必须重新建立引用关系。
`buildMap` 的 `createImageData`、双重像素循环、倒角法线计算、`putImageData` 与 `toDataURL()` 都在主线程产生实际 CPU、分配及字符串成本；地图是程序生成的 raster，不是零成本 GPU 素材。
`apply` 的成本主要来自全目标地图与 Data URI 重建；`setAmp` 只遍历整个 registry 更新 scale 和内联滤镜，不重算地图，但条目多时仍有 DOM 写入与后续渲染成本。
resize 以 150ms 防抖限制测量和变化条目重建，style/class 观察器则通过身份去重与尺寸相等短路来避免回环；两者都不等于没有成本。
滚动路径的成本由 rAF 合帧、50ms 更新门槛和仅限两条栏的写入分配；提高 `feDisp.scale` 只是改变位移参数，既不替代上述工作，也不意味着 GPU 渲染免费。

## 七、最小人工验证

先执行现有 [STYLE 检查](../agents/browser-checks.md#视觉风格与液态玻璃)；下列项目只补内部量。通过临时调试副本、断点或控制台观察暴露所需值，用完即弃，不在仓库留下独立测试脚本。
- 中性中心：固定盒的采样宽高取奇数，读取恰为 `(0,0)` 的中心采样点，断言 RGBA 为 `(128,128,0,255)`；不要以偶数网格中“最接近中心”的点代替。
- 左右方向：在宽固定盒、圆角为零的左右直边中点检查 R，左缘应大于 128、右缘应小于 128；采到 `d=0` 时分别为 255 / 0，G/B/A 仍应为 128/0/255。不要用角点混淆 X/Y 法线。
- 尺寸、圆角与 Alpha：核对 Canvas 采样尺寸公式，以及 `filter` / `feImage` / `feDisp` 的 `0/0/W/H` 和 `feImage.preserveAspectRatio=none`；抽查全图 B=0、A=255。分别用对称、非对称和椭圆圆角记录实际结果，后两者不得预设已被正确表达。
- 参数与极小尺寸：对 0/50/100 检查内部 amp 为 0/0.22/0.44；未触发半短边限幅时，普通 scale 为 6/14/21，面板为 12/26/41。再制造限幅平台区及 W/H 不大于 10 的宿主，确认没有把零折射或建图成功当成预期。
- 嵌套：打开收藏的清单浏览器，逐层检查 `.efav-modal` 与 `.efav-lists-menu` 的内联 URL 和对应 SVG；修复目标是父子 target 不同时各自引用 `lg-*`，被排除的内层节点计算后 `backdrop-filter` 为 `none`。当前实现会暴露双重滤镜，此项应记录缺陷而非写成已通过。
- 生命周期：临时统计 registry 总数、其中 `document.body.contains(entry.el)` 的活跃数及 SVG 数，重复创建/关闭 modal 与 `showToast`。稳定界面上活跃数与 SVG 数不应随轮次增长，旧宿主、旧 SVG 必须成对消失；当前结果用于复核 #62，不预设成功。
- 滚动：在具有明显局部纹理的背景上对 topbar、紧凑条分别裁剪比较滚动前、滚动中和停止后的透镜图像，确认没有持续停留旧画面；同时记录字符串是否实际变化、topbar 停止后的 1.08，以及 compactbar 的最后值，不虚构 compactbar 复原。
- 性能：在 `apply`、振幅遍历、resize 重建及滚动各阶段录制 Performance 长任务，结合 entry/SVG 数注释时间线；需要时再临时统计 `buildMap` 耗时和 Data URI 大小。只报告实际记录，不写未测得的帧率或耗时承诺。

## 八、已知边界与 issue 指针

- [#61](https://github.com/9E307/JavdbEmbySkin/issues/61)：设置路径会经 `applyStyleTheme` / `apply` 引发全量重建，调整设置联动时先确认成本归属。
- [#62](https://github.com/9E307/JavdbEmbySkin/issues/62)：局部 DOM 重建缺少 entry 注销，节点与 SVG 资源可累积；`clear` 只负责显式全清，不是逐宿主自清理。
- [#63](https://github.com/9E307/JavdbEmbySkin/issues/63)：非 Chromium 的 SVG backdrop filter 支持与降级仍待验证，不能把 CSS 模糊存在等同于折射工作。
- [#64](https://github.com/9E307/JavdbEmbySkin/issues/64)：仍有界面未配齐玻璃/液态样式或折射注册，排查看似“漏效果”的区域时同时检查 CSS 与 `TARGETS` / `ensureApplied`。
- [#180](https://github.com/9E307/JavdbEmbySkin/issues/180)：当前嵌套排除只有 `.emby-topnav` 特判；其它嵌套目标需要明确折射归属与真实 DOM 验证。

以上只标维护时最容易误判的边界。实际行为继续以 `buildMap`、`updateScale`、`ensureApplied`、`onScrollInvalidate` 和 `clear` 的当前实现为准，不把注释里的性能或兼容表述当作验证结果。
