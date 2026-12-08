# 液态玻璃的折射用 SVG 位移滤镜实现，位移图离线生成且不读取页面像素

液态玻璃要求面板中央透出基本清晰的背景，只在边缘倒角处向内折射，而 CSS 没有折射函数。`backdrop-filter` 用 `url()` 引用每个元素专属的 SVG `feDisplacementMap` 滤镜，位移图由 `buildMap` 按元素尺寸和圆角在 Canvas 上生成，与页面内容无关，像素搬移交给浏览器执行。

## 备选方案

- **只用 CSS 模糊**：做不到中心清晰、边缘折射，效果和毛玻璃没有区别。毛玻璃作为独立风格保留。
- **在主线程用 Canvas 读取背景像素再绘制折射**：背景里有跨域海报，读回像素会污染画布并抛出 `SecurityError`；逐帧逐像素处理会在滚动时占满主线程。

## 后果

- SVG 位移滤镜依赖 Chromium（Blink）的 `backdrop-filter: url(#...)` 能力；非 Chromium 内核（如 Firefox、Safari 及 iOS WebKit）经 `supportsLiquidGlassRefraction` 检测后在 `applyStyleTheme('liquid')` 中自动回退为毛玻璃（`emby-style-glass`）并清理 SVG 滤镜，避免因滤镜声明失效导致透明失真。
- Chromium 在 `backdrop-filter` 声明不变时复用合成结果。固定在视口顶部的顶栏和紧凑条背后的内容一直在变，要靠 `onScrollInvalidate` 在滚动时微调 `saturate()` 让声明字符串变化，否则透镜里的画面停在旧帧。
- 调节几何、强度或生命周期时，按 [液态玻璃专项说明](../design/liquid-glass.md) 查看实际写入点与当前边界；不把本篇的架构选择展开成调优手册。
