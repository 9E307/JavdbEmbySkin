# 主源码保持单文件零构建，GreasyFork 发布产物由 CI 自动切分

`main` 分支只维护一个用原生 JavaScript 编写、不转译也不打包的 `JavdbEmbySkin.user.js`，用于本地直接加载调试以及 GitHub Release 完整单文件分发。随着功能增长，单文件源码超出 GreasyFork 的 2,097,152 字符上限，而 GreasyFork 禁止通过压缩或混淆绕过限制；因此发布到 GreasyFork 的版本由 `scripts/build-greasyfork.mjs` 和 `.github/workflows/release-greasyfork.yml` 自动切分：静态样式从 `buildEmbyCSS` 语义化抽离为 `styles.css` 并经 `@resource` 与 `GM_getResourceText` 加载，位于主外层 IIFE 外部的 `@gf-split` 模块（如 `lib-features.js`）经 `@require` 独立加载；切分产物推送至独立的 `gf-dist` orphan 分支并按不可变 `gf-v*` Tag 托管（jsDelivr 地址附带 64 位小写十六进制 `#sha256=` 校验）。

## 备选方案

- **多文件源码加前端构建**（ES Modules 或 TypeScript，经 Rollup、Vite 或 webpack 输出）：日常开发不再是直接可装的 `.user.js`，还需维护打包工具链。
- **手工拆分多个 `@require` 文件维护**：需要人工同步多个文件的版本号和哈希，本地调试与排查用户反馈成本更高。
- **压缩或删除注释以压进 2 MB**：违反 GreasyFork 禁止压缩绕过上限的规则，且只能短暂拖延，随新功能增加仍会再次触顶。
- **外置文件直接引用 `main` 分支**：`main` 分支包含 `screenshots/` 等大体积媒体资产，仓库整体已超出 jsDelivr 的 50 MB 包限制，导致 `data.jsdelivr.net` 返回 403；隔离到仅含发布产物的 `gf-dist` orphan 分支可规避该限制。

## 后果

- 源码文件规模仍不适合通读，模块边界依赖分节注释维护；排查时按标识符或分节注释搜索定位，再按区间阅读。
- GreasyFork 版在安装或更新时依赖 jsDelivr 上的 `styles.css` 与外部 `@require` 模块（如 `lib-features.js`）可达；任一外部资源下载失败或 SRI 不匹配都会阻塞安装或更新。GitHub Release 的完整单文件版保留零外部安装依赖，作为直装兜底。
- 运行时仍按需从外部加载两类资源，失败只影响对应功能：Google Fonts 图标字体，以及第一次播放 m3u8 时下载的 hls.js（见 [ADR-0044](0044-hlsjs-runtime-from-jsdelivr.md)）。
- 可切分的 JS 模块必须声明在主外层 IIFE 之外（见 `CODING_STANDARDS.md` 的 `GF-SPLIT-OUTSIDE-IIFE`），避免本地单文件运行正常而切分发布后出现闭包变量缺失。
- 若未来外置 JS 逻辑占总代码比例过高，需进一步评估是否将子模块同步为 GreasyFork Library 以降低站外托管占比风险。
