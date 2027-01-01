# 编码规范

这是修改 `JavdbEmbySkin.user.js` 必须遵守的规则，每条写规则和违反后果；原则、红线、需同意事项、交付检查见 `AGENTS.md`，术语见 `GLOSSARY.md`，代码位置见 `docs/agents/code-map.md`，浏览器验证见 `docs/agents/browser-checks.md`，决策理由见 [ADR 索引](docs/adr/README.md)。

改代码前读「通用规则」和涉及子系统；审查时对照 diff 涉及的小节；代码与规则冲突按 `AGENTS.md` 第一节第 4 条报告。

## 通用规则

### 顶层执行与语法

- **USERSCRIPT-HEADER-LINE1**：文件第 1 行必须是 `// ==UserScript==`，前面不能有 BOM、空行或任何字符。否则脚本管理器识别不到元数据块，`@match` / `@grant` / `@connect` 失效或安装失败。（[ADR-0001](docs/adr/0001-single-file-no-build.md)）

- **TOPLEVEL-NO-TDZ**：IIFE 首次执行就运行的顶层代码及其调用的函数，只能引用声明在这段代码上方的 `const` / `let`（如早期守卫用到的 `PLUGIN_REGISTRY`）。否则抛出 TDZ `ReferenceError`，整个 IIFE 中止，脚本在该页完全不运行。（[ADR-0001](docs/adr/0001-single-file-no-build.md)）

- **SYNTAX-CHECK**：修改 `JavdbEmbySkin.user.js` 后必须运行 `node --check JavdbEmbySkin.user.js` 并确认通过。否则语法错误会让整个脚本无法解析，所有功能都不能运行。

- **LF-LINE-ENDINGS**：仓库文件使用 LF 行尾，改动后确认 `git diff --stat` 没有因整文件行尾转换造成的变化。否则无关的行尾差异会淹没真实修改，审查无法聚焦代码变化。

### DOM 与观察器

- **SKIN-CSS-SINGLE-SHEET**：皮肤 CSS 只放在 `#javdb-emby-skin` 样式表里，关闭时整体移除。写进其他样式节点或原生元素内联样式的规则会在关闭后残留，原生页面无法复原。

- **TEARDOWN-REGISTER**：新增注入节点（含 `<head>` 字体 `<link>` 与样式表）、皮肤延迟定时器（经 `clearDelayedSkinTimers` 回收）、`window` / `document` 级监听、Observer 或 `<html>` 上的状态类时，同一次改动里要在 `removeEmbyDOM` 登记清理（自管浮层还要加入 `SKIN_CHROME_SEL`）。漏登记会在关闭皮肤后残留可见或后台空转，再开启时出现重复 id 的两份节点。

- **MO-CHILDLIST-ONLY**：全局观察器 `observeMutations` 只观察 `childList` 与 `subtree`，不加入 `attributes` 或 `characterData`；脚本自管且频繁变化的浮层、面板要把选择器加入 `SKIN_CHROME_SEL`。否则样式写入和面板渲染会让回调连续触发，页面卡死。（[ADR-0006](docs/adr/0006-childlist-observer-region-filter.md)）

- **MO-COMPARE-BEFORE-WRITE**：被 MutationObserver 观察的区域内，写入前先比对当前值，相同就不写（如 `syncCircleActiveByType` 只在图标文字不同时改 `textContent`）。否则观察器被自己的写入再次触发，形成无限循环。

- **SAFE-INSERT**：参考节点来自后代查询或父容器属于 JAVDB 原生结构时，必须经 `safeInsertBefore` 插入，且它保持三级回退并吞掉每一级的异常；只有参考节点是 `x.nextSibling`、`parent.firstChild` 这类自己持有的直接子节点时才直接调用 `insertBefore`。否则 JAVDB 调整嵌套后抛 `NotFoundError`，标签栏、面板缺失，`restructureGrid`、`switchTab` 的后续逻辑全部中断。（设计说明：`docs/design/native-ui.md`）

- **JS-NOT-SIMPLE**：JS 选择器里的 `:not()` 只放简单选择器，排除祖先改用基础查询加 `closest` 过滤（如 `isPanelInternalList`、`isRecommendList`）。否则不支持复合 `:not()` 的引擎直接抛 `SyntaxError`，无限滚动、网格重构等整段逻辑中断。

- **CSS-COMPLEX-NOT-ISOLATE**：CSS 里含复合 `:not()`（如 `:not(#emby-favorites-panel *)`）的选择器单独写成一条规则，不与必须生效的选择器放在同一逗号列表。否则不支持该语法的内核丢弃整条规则，列表里的其他隐藏或布局效果一起失效。

- **LAYOUT-ENABLED-FUSE**：新增的异步布局或 DOM 重组入口，开头必须以 `enabled` 熔断（现有的是 `WaterfallEngine.layout`、`WaterfallEngine.schedule`、`ensureLayoutClasses`、`restructureGrid`）。否则关闭皮肤后迟到的回调会在原生 CSS Grid 上写入 `translate3d`，卡片整体右偏。（[ADR-0013](docs/adr/0013-js-masonry-absolute-positioning.md)）

- **SANITIZE-INPUT-TYPES**：`sanitizeSearchInputs` 只能改 `type` 为空、`text`、`search` 的输入框，新增选择器也不能绕过这道类型检查。否则以图搜的 file 输入、复选框、滑块等会被改成 search 而失效。

- **SANITIZE-NO-NODE-MUTATION**：`sanitizeSearchInputs` 只能改属性、改值和绑定监听，不能增删节点。它在 `observeMutations` 的每批突变里对整个文档运行，增删节点会让观察器自触发循环。

### 存储

- **IDB-KEYPATH-MATCH**：写入时的仓库名和主键字段必须与 `onupgradeneeded` 一致（`movies` 用 `code`，`lists` / `gallery` 用 `id`，`meta` / `notes` 用 `key`，`actorGenders` 用 `slug`）。否则 `put` 抛 `DataError`，整批事务回滚。

- **IDB-TX-NO-AWAIT**：创建事务后必须在同一段同步代码里发起全部请求，中间不等待网络请求或定时器。否则事务已自动提交，后续请求抛 `TransactionInactiveError`。

### 网络

- **NET-HEADERS-PASSTHROUGH**：网络层原样转发调用方的请求头，不添加或改写 `Referer`、`Origin`、`User-Agent`；防盗链请求头由调用方设置。否则改写会作用到所有请求，把伪造的来源发给无关站点。

### 安全与转义

- **ESCAPE-UNTRUSTED-HTML**：来自用户、备份、云端列表（`openCloudBackupListModal` 的服务名与时间字段）或网络（`syncRecentChangelogOnline` / `checkAboutVersionUpdate` 与 `renderGallery` 异常文案）的字符串拼进 HTML 前必须经 `escapeHtml` / `escapeAttr`，拼进 `href` 的可配置地址必须经 `safeHref`（播放站模板经 `buildSitePlayUrl`）；`formatMarkdownLine` 须先对原文调用 `escapeHtml` 再做受限 Markdown 替换，且 `sessionStorage` 只缓存原始 Markdown（`javdbEmbyRecentChangelogMd_v4`）而不直接缓存渲染后 HTML。否则一份恶意备份、篡改的远程响应或异常同源缓存就能在 javdb.com 页面执行脚本，读取面板里回填的凭据。
- **LINK-EXTERNAL-NOOPENER**：外部站外新标签跳转（`target="_blank"`，包含 `buildInfoSitesHtml`、外部 `#emby-play-btn`、LTX 外链、javspyl 跳转以及「关于与说明」面板全部第三方链接）必须同时附带 `rel="noopener noreferrer"`；指向 JAVDB 同源页的新标签跳转（含官方 `#emby-play-btn`、金标榜单、元数据纠错番号链接、画廊代码链接、捕获委托的 `.efav-actor-badge` 与 `ListCardNewTabManager` 改写的列表卡片）使用 `rel="noopener"`（不加 `noreferrer` 以保留同源来源）。否则外部页面可通过 `window.opener` 操纵原标签页或获取来源 URL，而同源链接误加 `noreferrer` 会影响依赖来源判断的页面流程。（[ADR-0012](docs/adr/0012-plans-wall-early-redirect.md)）

### 图片

- **IMG-FB-NO-INLINE**：模板不得写内联 `onerror`，新的图片降级逻辑加进 `handleImgFallback`。否则严格 CSP 下处理器被拦截，图片失败后没有降级。

- **IMG-FB-NO-LOOP**：`handleImgFallback` 新增的换址分支必须以目标地址与当前地址不同为前提，并保留 `IMG_FB_MAX_TRIES` 上限。否则会出现 error、换址、再 error 的无限循环。

- **IMG-FB-RESET-TRIES**：主动给元素重设图片地址时要删除 `dataset.imgFbTries`。否则新地址的降级链从已耗尽的计数开始，第一次失败就被隐藏。

- **IMG-FB-OWN-ONLY**：皮肤关闭时 `handleImgFallback` 只能处理脚本自有图片，即带 `data-official-avatar`、`data-gfriends-actress`、`data-large`、`data-img-fb-hide` 之一，或是 `emby-site-logo`、`aboutlogo.webp` 的图片。否则会改动原生页面的图片表现。

- **IMG-FB-SIBLING-BADGE**：需要后继徽章的脚本图片，备用元素须带明确受控类名并紧跟在 `img` 之后且默认隐藏；`handleImgFallback` 与 `refreshAllAvatarsUI` 只经 `getAvatarFallbackEl`（匹配 `.efav-actor-ava-fallback`、`.efav-stack-circle-fallback`、`.emby-actor-ava-fallback`、`.actor-search-ava-fallback`）或 `.emby-site-logo-fallback` 显示备用徽章，头像终态失败时一并清空父级 `.ava` / `.efav-actor-ava-wrap` 的 `backgroundImage`。否则默认分支和次数超限分支会误把无关紧邻节点（如筛选器 `.efav-opt-name`）改成 `inline-flex`，或被容器背景遮挡首字徽章。
- **COVER-CROP-RIGHT**：需要竖版展示 JAVDB 横版封套时，按右半正面取景（如 `object-position: right center`，必要时放大贴右），不得居中裁切。否则封套中缝、书脊进入主体，或人像被切去一半；完整封面和悬停大图不受此取景限制。（设计说明：`docs/design/native-ui.md`）

## 界面兼容矩阵

新增、移植或调整界面时逐项确认。

| 维度 | 要求 | 详见 |
|---|---|---|
| 视觉风格 | 经典风格写默认规则，毛玻璃写在 `html.emby-skin.emby-style-glass` 下，液态玻璃写在 `html.emby-skin.emby-style-liquid` 下；三套风格下文字可读、不透出原生底色 | 视觉风格与液态玻璃 |
| 配色与折射 | 颜色、圆角、强调色用现有的 `--e-*` 变量，不另起一套配色；需要折射的浮层加入 `LiquidGlass` 的 `TARGETS` 或创建后调用 `LiquidGlass.ensureApplied`；液态玻璃容器不设 `contain: paint` / `contain: strict` | 视觉风格与液态玻璃 |
| 样式作用域 | 皮肤样式都以 `html.emby-skin` 为前缀，皮肤关闭时不作用于原生页面 | 通用规则、SPA 路由与皮肤生命周期 |
| 原生区域控件 | 插进原生页面区域、与原生按钮并排的控件（如磁力行的「在线验证」）用 JAVDB 原生的 Bulma 样式，与相邻按钮一致；它弹出的面板或弹窗仍按上面几行适配 | 磁力验车、视觉风格与液态玻璃 |
| 列表布局 | 标准网格、瀑布流、动态聚焦三种布局都能正常显示；布局专属的尺寸更新、显隐及销毁走各自的统一入口 | 布局引擎与原生网格恢复 LAYOUT-REFRESH-EXPLICIT、动态聚焦与悬停大图 |
| 详情页封面 | 四种封面形态都能正常显示；融合模式下不异步改变 hero 与标题上方区域的高度 | 封面模式、FUSION-NO-ASYNC-HEIGHT |
| 竖版取景 | 横版封套在竖版窗口中展示右半正面，不以中缝为视觉中心 | 通用规则 COVER-CROP-RIGHT |
| 浮层与弹窗 | 脚本自己管理的浮层接受观察器过滤与关闭复原的配套检查 | MO-CHILDLIST-ONLY、TEARDOWN-REGISTER |
| 皮肤关闭 | 关闭皮肤后原生页面复原，没有残留节点、样式、类名或空转的监听 | 通用规则、布局引擎与原生网格恢复 |
| 鉴权页面 | 登录、注册、找回密码页面不注入任何内容 | Rails 会话、登出与 CSRF/Referer |
| 输入框 | 新增的搜索或文本输入框经 `sanitizeSearchInputs` 处理；凭据输入框按凭据输入规则处理 | 通用规则、首次运行零侵入与搜索框防误填、凭据与备份安全 |
| 图片 | 图片加载失败交给 `handleImgFallback`，不写内联 `onerror`；需要降级到官方图的头像带 `data-official-avatar` | 通用规则、演员头像与实体悬浮卡、图床、相对路径、无水印封面与图片降级 |

## 子系统规则

## 一、架构与基础设施

### 单文件架构、元数据与版本号

- **NO-REQUIRE-DEPENDENCY**：`main` 分支主源码 `JavdbEmbySkin.user.js` 不手动引入 `@require`、`@resource` 或构建依赖，第三方运行时库（如 `hls.js`）继续按需加载、固定版本号，加载失败只让对应功能降级；GreasyFork 发行产物所需的 `@resource`（`embySkinCSS`）及后续 `@require` 声明仅由 `scripts/build-greasyfork.mjs` 统一注入，并绑定不可变 `gf-v*` Tag 与 64 位小写十六进制 `#sha256=` SRI。否则主源码失去零构建直跑能力，或外部资源地址变动导致主脚本与资源版本错配、SRI 校验失败。（[ADR-0001](docs/adr/0001-single-file-no-build.md)）
- **GF-SPLIT-CSS-STATIC**：`buildEmbyCSS(accent)` 必须保持为单一 `return \`...\`;` 模板字面量，且动态插值仅允许 `${accent}`（不包含占位符 `__EMBY_ACCENT__`），不得插入其他 JS 表达式或分支逻辑。否则 `scripts/build-greasyfork.mjs` 会拒绝抽离或无法保持与原函数输出字节级一致。（[ADR-0001](docs/adr/0001-single-file-no-build.md)）
- **GF-SPLIT-OUTSIDE-IIFE**：任何用于切分的 `/* @gf-split:start <id> */` 至 `/* @gf-split:end <id> */` 代码块必须声明在主外层 IIFE 之外，并仅通过显式上下文参数与内核通信，不得访问主 IIFE 闭包变量。否则单文件开发态正常运行，切分发布到 GreasyFork 后会抛出 `ReferenceError`。（[ADR-0001](docs/adr/0001-single-file-no-build.md)）
- **INIT-MODULE-TRYCATCH**：在 `init()` 里新增的模块初始化调用各自包一层 `try/catch`。否则一个可选模块抛错，其后的初始化（包括 `observeMutations`）全部不执行，页面停在半初始化状态。
- **NO-NEW-GLOBALS**：新模块的状态和接口留在 IIFE 闭包里，不向 `window` / `unsafeWindow` 新增模块对象或接口（只记录「已绑定」的 `window.__*` 标记除外），页面上下文只暴露 `FAV`、`FAVUI`。否则命名冲突难以发现，挂到 `unsafeWindow` 的接口会被页面上的任何脚本调用。

### 本地存储（IndexedDB 与内存缓存）

- **FAV-DB-VERSION-MONOTONIC**：`FAV_DB_VERSION` 只能增大，不得低于 15。否则 `open` 失败，收藏夹的全部读写报错。
- **IDB-SCHEMA-UPGRADE**：新增仓库要提升版本号，并在 `onupgradeneeded` 里用 `objectStoreNames.contains` 守卫创建；对已有仓库增删索引要经升级事务通过 `e.target.transaction.objectStore(...)` 补建或清理（v15 已清理 `movies` 仓库六个零引用索引），不能只写进现有的 `if (!contains)` 分支。否则已安装用户的库里残留无效结构或缺少仓库，调用时抛 `NotFoundError` 或增加写入开销。
- **IDB-BULK-MERGE**：多条记录的合并写入（导入、同步）先用一次 `dbAllMovies()` 读出全表在内存里合并，再经 `dbPutMovies` / `dbBulkPut` / `dbBulkDelete` 分批写回，不在循环里逐条 `await dbGetMovie` / `dbPutMovie` / `dbDeleteMovie`。否则上万条记录产生上万次事务，导入和同步期间页面长时间无响应。
- **IDB-OPEN-RESET**：`dbOpen` 在打开失败、超时或连接关闭时清空 `favDbPromise`，收到 `onversionchange` 时关闭连接；`req.onsuccess` 开头先检查 `settled`，超时转入重试后迟到的旧连接必须立即 `idb.close()` 并返回，不绑定监听也不调用 `clearFavDbError`。否则后续调用永久拿到已 reject 的 Promise，或其他标签页的升级和删库一直被阻塞、迟到旧连接泄漏并清空在用连接。
- **IDB-WRITE-TX-COMPLETE**：所有读写路径（单条经 `dbWriteTx`，批量经 `dbBulkWrite` / `dbReplaceLists` / `dbClearNotes`、`clearAll` 单事务六表原子清空，以及 `javdb_top250_cache` 的写/删事务）须等待 `tx.oncomplete` 后 resolve 并在 `tx.onerror` / `tx.onabort` 时 reject；`runIntegrityCheck` 须覆盖 `FAV_STORES_META` 全部六个仓库（含 `notes`）；`FAV.getAll` 读取异常须保留 `.error` 字段，`FAVUI.reload` 遇错保留旧 `cache` 并渲染可重试错误态且跳过孤儿清洗。否则事务提交期中止会误报成功、永久挂起、半清空，或将读取失败误渲染为「尚无数据」诱导用户重同步。
- **CACHE-SUCCESS-ONLY**：持久化缓存（`javdb_top250_cache`、`meta` 里的剧照嗅探缓存和 Gfriends 头像索引）只写成功结果，失败和空结果只留在会话内存。否则一次偶发的网络失败会被当作有效结果缓存数天。
- **FAV-PERSIST-THEN-MIRROR**：修改用户数据时先持久化，成功后再更新内存镜像（画廊收藏经包装后的 `dbPutGallery` / `dbPutGalleries` / `dbDeleteGallery` / `dbClearGallery` 维护 `collectedSet` 并记录单调 `galleryMutationSeq` 与有序操作日志，`_gallerySyncFromRows` 按读前序号重放并发变更或重读，防止全量只读覆盖增量写），并派发 `emby-fav-changed`；作品、清单、画廊与备注持久化成功后同时经 `BroadcastChannel`（`javdb_emby_fav_sync`）向同源其他标签页广播变更以刷新内存镜像与界面（`FAVUI` 对少量单番号变更优先增量补丁）。否则界面显示旧状态、跨标签页不同步，迟到的全量读会覆盖刚收藏的画廊项，或显示一个实际没有写进库的状态。
- **MEMCACHE-CAPPED**：长会话的内存缓存经 `memCacheSetCapped` 设上限。否则无限滚动浏览几千张卡片后，内存持续增长。
- **GROWING-DATA-IN-IDB**：随数据量增长的新数据放 IndexedDB，不放 `localStorage`。否则超出配额后写入静默失败，数据丢失，每次读写还会阻塞主线程。
- **DESTRUCTIVE-OPS-USER-CONFIRM**：`clearAll`、覆盖导入与手动执行的 `indexedDB.deleteDatabase('javdb_emby_fav')` 只能由用户确认或显式在控制台触发，不得在脚本中提供自动删库流程或向页面挂载一键删库函数。否则只存在本地的纠错、备注、画廊收藏会丢失，同步清单也拉不回来。（[ADR-0038](docs/adr/0038-expose-fav-to-page-console.md)）

### 网络调度层

- **NET-GET-ONLY-MERGE**：只有 GET 能得到合并键和备忘，带 `Authorization`、`Range` 或流式回调（`onprogress`、`onreadystatechange`）的请求必须旁路。否则写请求被合并导致写入丢失，不同身份的响应互相串用，分片探测拿到别的字节区间。（[ADR-0035](docs/adr/0035-two-layer-request-coalescing.md)）
- **NET-SIGNAL-NO-UPPER-MERGE**：带外部 `signal` 的请求不得进入 `embyNetRun` 的 Promise 合并（`__buildNetDedupeKey` 返回 `null`）。否则一个调用方取消，共用 Promise 的其他调用方一起失败。
- **NET-REFCOUNT-ABORT**：下层取消只经 `makeSubHandle` 生成的订阅者句柄，不得把底层请求句柄交给调用方，仍有订阅者时不得中止底层请求。否则一个调用方取消会中断其他调用方在等的请求。（[ADR-0035](docs/adr/0035-two-layer-request-coalescing.md)）
- **NET-RETRY-OVERLOAD-ONLY**：`embyNetRun` 的重试条件只匹配精确 HTTP 状态码 `429`、`503`（无 `status` 字段时仅匹配 `^HTTP\s+(?:429|503)\b` 前缀），不得做宽松子串匹配或加入 403、401、超时与网络错误。否则含 `-429`/`-503` 的番号、鉴权失败或 WAF 拦截会被误重试或延后反馈，加重风控。
- **NET-NO-GLOBAL-LIMIT**：网络层不设全局并发上限，限流放在业务模块自己的队列里。否则后台任务占满名额，前台封面、预览和翻页请求排队卡住。
- **NET-HEADER-SIG**：同一 URL 要靠某个请求头拿到不同响应时，要把这个头加入 `__gmHeaderSig`。否则并发请求按第一个调用方的请求头发出，后到的调用方拿到不属于它的响应。（[ADR-0035](docs/adr/0035-two-layer-request-coalescing.md)）
- **NET-FRESH-BYPASS-MEMO**：必须拿到最新内容的 GET（随机结果、写后读、云端备份）要带 `Authorization` 头、命中 `__gmMemoExclude`，或在 URL 里加时间戳。否则 5 分钟内拿回的是 `__gmMemo` 里的旧响应。（[ADR-0035](docs/adr/0035-two-layer-request-coalescing.md)）
- **NET-ANON-DIRECT-GM**：`gmHttpRawRequest` 已支持转发 `opts.anonymous`（`GM_xmlhttpRequest` 传 `anonymous: true`，页面 `fetch` 回退传 `credentials: 'omit'` 并挂接超时 `AbortController`），`gmHttp.get` 支持第三参数 `opts` 透传选项；需要匿名访问的第三方只读请求必须显式传 `anonymous: true`（不经重试与单飞时仍直接调用 `GM_xmlhttpRequest`）；`__gmWrapped` 对超过 `__gmMemoMaxLen`（512KB）的响应不写备忘，且底层 `__gmRawXhr` 同步抛错时经 `finish('error', err)` 清理 `__gmGetInFlight`。否则请求可能携带目标站 Cookie、超时悬挂或让大体积资产长期驻留备忘。
- **NET-MERGE-FORWARDED-OPTS**：走合并路径的请求只能依赖 `__gmWrapped` 转发的选项，需要 `user`、`password`、`cookie`、`context` 或其他回调时改用 `__gmRawXhr`，或扩展转发列表。否则这些选项在合并路径上被静默丢弃。（[ADR-0035](docs/adr/0035-two-layer-request-coalescing.md)）

## 二、用户数据

### 个人评分与 JAVDB 评分

- **SCORE-NO-OFFICIAL-FILL**：不得用 `rating.score` 或其取整值写入、补齐 `userScore`。否则官方均分冒充个人评分，用户原有评分被替换后无法恢复。
- **RATING-READ-ONLY**：`rating` 只由页面解析（`parseJavdbRatingText`）或官方接口数据写入，不向 JAVDB 提交，也不用 `userScore` 推算或修改。否则「评分 高→低」排序和卡片信息行会混入个人分。
- **SCORE-VALID-RANGE**：写入或导入 `userScore` 必须先经 `validUserScore` 严格校验为 1～5 的整数（非数字、小数或越界均视作无效）；未评分用 `delete` 或 `null` 表示，不存 0；合并时若两端都无效或最终 `reviewStatus !== 'watched'` 则删除字段。否则越界值会在卡片上显示成「我的评分: 7 星」，非 `'watched'` 状态或 0/非整数会随备份扩散到其他设备。
- **SCORE-READ-CHECK**：判断已评分用 `typeof s === 'number' && s > 0`，`null`、`undefined`、`0` 都算未评分。否则只判 `=== undefined` 或 `=== null` 会把新建记录（`null`）或清除过评分的记录（`undefined`）误判为有分。
- **SCORE-CLEAR-ON-UNWATCH**：标记变为想看或取消时，在同一次写入里删除 `userScore`；展示个人分前先确认 `reviewStatus === 'watched'`。否则想看或已取消的作品带着残留评分出现在界面和备份里。
- **SCORE-CLEAR-CONSERVATIVE**：读不到个人分时保留本地分，只有标记离开看過，或同步的五个分桶全部完整且记录 `reviewSyncedAt` 不晚于同步开始时才清除。否则 DOM 变化、登录过期或单个分桶失败会批量抹掉个人评分。
- **SCORE-NOT-RETENTION**：`userScore` 不构成作品记录的保留理由，也不作为孤儿清洗的豁免条件。否则未登录时无清单的想看被清掉、带评分的看過永久残留，深度清理也删不掉。（[ADR-0041](docs/adr/0041-orphan-purge-exemptions.md)）
- **SCORE-IMPORT-LOCAL-WINS**：`importJSON` 合并导入通过 `mergeMovieRecords` 将 `reviewStatus` 与 `reviewSyncedAt` 成对按时间戳比较，个人评分仅在最终标记为 `'watched'` 且通过 `validUserScore` 校验时以本地有效分优先保留；本地非空 `customCover` 与旧版 `notes`（经 `trim()`）同样优先保留。否则旧备份会回滚本机评分、覆盖更新的标记状态、或抹掉本机自定义封面与旧版备注。（[ADR-0025](docs/adr/0025-merge-richness-base-protected-fields.md)）
- **SCORE-SUBMIT-USER-ONLY**：向 JAVDB 提交 `video_review[score]` 只在用户点击星级时发生，提交前校验登录。否则后台请求会改写用户在 JAVDB 的评价，或未登录时被 302 伪装成成功写进本地。

### 被动采集与用户数据保护

- **PASSIVE-COLLECT-NO-NETWORK**：被动采集只用 `parseDetail(document)` 读当前文档，不发网络请求。否则变成后台访问详情页，污染账号并触发反爬。
- **PASSIVE-NO-NEW-RECORD**：被动采集不为不在库的作品建记录，页面数据只写 `Top250ViewManager.cacheMovieDetail`。否则纯浏览过的作品混进收藏夹，随后又被孤儿清洗删掉。（[ADR-0002](docs/adr/0002-ranking-cache-separate-db.md)）
- **PASSIVE-DEDUPE-COOLDOWN**：`passiveCollect` 必须合并同路径的在途执行，并给已完成的采集保留短冷却（具体窗口在实现中统一维护）。否则同一页面的多个入口会重复写库和提示，删除分支基于同一份旧快照互相竞争。
- **PASSIVE-LOGIN-GATE**：只有 `isJavdbUserLoggedIn()` 为真且原生操作区已渲染时，才用页面标记覆盖本地标记；判定为已取消还要求页面经 `isStrictlyUnmarkedOnDetail` 确认既没有激活的想看/看過按钮，也没有 `.review-title`（`runPassiveCollect` 与 `runComplete` 共享该守卫）。否则未登录或 DOM 未就绪的页面被当成「已取消标记」，清空标记甚至删除记录。
- **CUSTOMMETA-OVERLAY**：纠错只写入 `customMeta` 差异层，经 `getEffectiveMovie` 叠加展示，不改官方字段。否则纠错会被下一次被动采集或同步覆盖，自愈也失去比较基准。（[ADR-0007](docs/adr/0007-custom-meta-overlay.md)）
- **CUSTOMMETA-EMPTY-DELETE**：保存纠错或自愈后，差量全部为空时删除整个 `customMeta`。否则空壳纠错会让记录永远不被自动删除，也不会被孤儿清洗。（[ADR-0007](docs/adr/0007-custom-meta-overlay.md)）
- **RECORD-KEEP-USER-FIELDS**：刷新官方字段时在已有记录上原地修改，用外部数据重建记录时显式继承用户资产字段（`listIds`、`reviewStatus`、`userScore`、`customMeta`、`views`、`customCover`、旧版 `notes` 等）。否则整体替换会丢掉纠错、标记、评分和备注。（[ADR-0007](docs/adr/0007-custom-meta-overlay.md)）
- **SELF-HEAL-WRITE-OFFICIAL**：自愈删掉已被官方吸收的差量后，要把这次抓到的 `actors`、`categories`、`director`、`maker`、`series` 写回记录的官方字段。否则差量已删而官方字段仍是旧值，展示时缺项。（[ADR-0007](docs/adr/0007-custom-meta-overlay.md)）
- **SELF-HEAL-USER-TRIGGERED**：批量云端自愈 `runBatchCloudCheck` 只能由用户点击 `#btn-meta-cloud-sync` 触发，不做后台巡检。否则后台逐条请求详情页，污染账号。
- **AUTO-DELETE-ALL-EMPTY**：自动删除作品记录前必须确认 `listIds`、`reviewStatus`、`customMeta`、作品备注四项全空，备注用 `hasWorkNote` / `workNoteCodeSet` 同时查 `notes` 表和旧版 `m.notes`；自动 `dbPurgeOrphanMovies()` 在任何登录态下都只清理这四项全空的纯孤儿，唯一例外是设置中心 `#btn-data-purge` 手动触发（`cleanUnlinkedStatus: true`）且登录态为 `'out'` 或 `'in'` 加用户确认时才清理无清单的标记记录。漏查任何一项或自动清掉无清单标记都会在会话过期时删掉用户资产。（[ADR-0041](docs/adr/0041-orphan-purge-exemptions.md)）
- **NOTE-READ-FAIL-KEEP**：备注读取失败时按「有备注」处理（`hasWorkNote` 返回真），批量路径（`dbPurgeOrphanMovies`、`runSync`、`syncReviewStatus`）放弃本次删除。否则一次 IndexedDB 读取失败就会变成批量误删。
- **DELETE-RECHECK-LATEST**：全部单条写入与删除路径（`handleReviewWrite`、`runPassiveCollect`、经 `applyAndCommitListChange` 提交的三条清单写路径、`runComplete`/`applyDetail`、以及收敛至 `FAV.mutateMovie` 的 `updateCoverReviewStatus`、`fetchAndSaveDetail`、`setupDetailMetaEditor.saveMovieRecord`、`renderFullMetaCorrectList` 单条清除、`runBatchCloudCheck` 与 `syncTop250Details`）在跨网络或异步校验写库与 `dbDeleteMovie` 前须重新 `dbGetMovie` 复核最新记录，并以 `latest` 为写回基底（`handleReviewWrite` 仅局部写入本次变更字段，不合并旧快照）；单条写入均通过 `enqueueMovieWrite` 按番号串行队列化执行，并折叠排队中的重复弹窗校准；`dbPurgeOrphanMovies` 扫描候选后须在单次 `['movies', 'notes']` 读写事务内同步复核保留条件与备注再删除。否则滞后快照或弹窗/定时器并发会覆盖并发新增的资产、误删刚加备注或清单的作品，或复活已删记录。
- **DETAIL-HREF-GUARD**：写入或复用 `detailHref`（含 `applyAndCommitListChange`、`runPassiveCollect`、`handleReviewWrite` 与远程拉取回填）必须经 `isValidDetailHref` 校验为当前番号对应 `/v/{slug}`，旧记录缺失有效路径时先经 `resolveDetailHrefByCode` 解析。否则错误路径或外链混入后无法同步与跳回详情页。
- **PASSIVE-DIFF-NONEMPTY**：`diffDetail` 在页面解析出非空 `actors` 或 `categories` 时须比对演员改名及键值集合增删，并与 `fillDetailFromPage` 非空覆盖契约一致。否则官方改名或增删标签/演员时 `runPassiveCollect` 提前返回，官方元数据长期停在旧值。
- **PASSIVE-LOCALE-GUARD**：当 `SET_KEYS.favLibLocale` 未设为 `'follow'` 且 `detectDetailUiLocale` 检出页面语言与收藏库主语言不一致时，`diffDetail`、`fillDetailFromPage` 与 `runPassiveCollect` 须按稳定 ID（`normalizeTagHrefKey` / 实体 `slug` / 分钟数）比对并保护已有基准语言文案、跳过 `tryAutoHealCustomMeta`，新遇到且本地已有映射的 ID 自动转写为主语言。否则切换繁体或英文浏览详情页会把库内标签、实体名与时长批量分裂成多语言重复项并误触发纠错自愈。
- **ORPHAN-PURGE-BREAKDOWN**：`dbPurgeOrphanMovies` 始终保护含 `customMeta` 或备注的记录，未开启 `cleanUnlinkedStatus` 或登录态不明确时仅清理纯孤儿，并返回 `{ total, pureOrphans, unlinkedStatus }` 明细对象。否则会话过期或未判定登录态时会误删仅带标记藏品，调用方也无法区分展示清理构成。
- **META-EDITOR-DB-ONLY**：`setupDetailMetaEditor` 判断当前作品是否可编辑与入库只以 `FAV.dbGetMovie(code)` 为准（不回退原生 DOM 状态），`saveMovieRecord` 写前重新 `dbGetMovie` 复核，记录不存在时返回 `false` 并中止写入。否则未收藏作品或刚被移除的作品会因纠错写出一份幽灵记录。
- **OFFICIAL-MERGE-NONEMPTY**：`fillDetailFromPage` 与各采集、自愈写回路径合并官方字段（`duration`、`director`、`maker`、`series`、`rating`、`categories`、`actors`、`awards`）时只写入非空新值（非空 `awards` 通过 `mergeAwardsList` 按榜单名称去重合并），不得用缺失或空字段覆盖已有官方值；`tryAutoHealCustomMeta` 同样只在解析出非空 `actors` / `categories` 时比对自愈，避免空解析误删 `deleted` 纠错。否则不完整的页面或缓存片段会抹掉已采到的官方元数据或用户纠错。

### 登录态与孤儿清洗

- **LOGIN-DOM-ONLY**：登录态只经 `getJavdbLoginState` / `isJavdbUserLoggedIn` 从页面 DOM 判断，不读 `document.cookie`，也不看 `csrf-token` 是否存在。否则读不到 HttpOnly 会话 Cookie，已登录被判成未登录；游客又因带有 `_rucaptcha_session_id` 和 `csrf-token` 被判成已登录。（[ADR-0020](docs/adr/0020-tri-state-login-detection.md)）
- **LOGIN-UNKNOWN-NOT-OUT**：`'unknown'` 不得当作 `'out'`；自动 `dbPurgeOrphanMovies()` 在所有登录态下都保留无清单的标记记录，只有手动 `#btn-data-purge`（`cleanUnlinkedStatus: true`）且明确 `'out'` 或 `'in'` 加用户确认时才删除它们。否则导航栏未渲染或会话过期时打开收藏夹，会批量删掉无清单标记及其附带的本地字段。（[ADR-0020](docs/adr/0020-tri-state-login-detection.md)、[ADR-0041](docs/adr/0041-orphan-purge-exemptions.md)）
- **LOGIN-CHECK-BOTH-LAYERS**：会写 JAVDB、或会往本地写清单、标记、关注的入口，UI 层和底层函数都先检查 `isJavdbUserLoggedIn()`。否则游客请求被 302 到登录页后拿到 200，脚本把失败当成功，写入幽灵记录。（[ADR-0020](docs/adr/0020-tri-state-login-detection.md)）
- **ORPHAN-KEEP-META-NOTES**：有 `customMeta` 或作品备注的记录永远不被孤儿清洗删除，备注要同时查 `notes` 表（`workNoteCodeSet`）和旧版 `m.notes`（`legacyWorkNote`）。否则只存在本地的纠错和备注被删后无法从 JAVDB 恢复。（[ADR-0041](docs/adr/0041-orphan-purge-exemptions.md)）

### 云端备份与合并导入

- **MERGE-NO-DELETE**：云端「恢复导入」必须调用合并模式（确认文案说明不删本地记录），合并模式不得删除本地记录或清空任何仓库。否则一次恢复或误点就会抹掉只存在于本设备的数据。（[ADR-0025](docs/adr/0025-merge-richness-base-protected-fields.md)）
- **MERGE-PROTECTED-FIELDS**：无论哪方成为基底，都必须回填受保护字段表中的全部字段（`listIds`、`customMeta`、`userScore`、`views`、`reviewStatus`、`reviewSyncedAt`、`reviewId`、旧版 `notes`、`customCover`、`awards`、`awardsChecked`、`listSyncedAt`、`updatedAt`）。否则落败方的用户资产会随整条记录一起丢失，或丢失 `reviewId` 导致快捷修改评分触发 422、丢失榜单荣誉与时间戳。（[ADR-0025](docs/adr/0025-merge-richness-base-protected-fields.md)）
- **MERGE-LISTIDS-UNION**：合并时 `listIds` 必须取两边并集。否则作品会从另一端加入的清单中消失，失去归属的记录还可能被孤儿清洗删除。（[ADR-0025](docs/adr/0025-merge-richness-base-protected-fields.md)）
- **MERGE-META-NOTES-TS**：`customMeta` 按自身 `updatedAt` 取新（相等保留本地）而不跟随记录级胜者，`notes` 表按 `updatedAt` 比较（本地严格更新才保留本地）而不整批覆盖。否则旧快照或旧备份会覆盖用户较新的纠错和备注。（[ADR-0025](docs/adr/0025-merge-richness-base-protected-fields.md)）
- **MERGE-VIEWS-MAX**：合并时 `views` 取两边最大值。否则浏览次数在导入后倒退。（[ADR-0025](docs/adr/0025-merge-richness-base-protected-fields.md)）
- **MERGE-NULL-PROTO-INDEX**：`importJSON` 里以番号或备注 key 为键的索引和去重表（`oldById`、`decided`、备注索引）用 `Object.create(null)` 创建。否则备份文件里键名与 `__proto__`、`constructor` 等原型属性相同的行会命中原型，被误判为已存在或已定稿。
- **MERGE-DECIDE-ONCE**：一次导入里同一番号只定稿一次，文件内重复出现的番号只取第一条。否则后一条重复行会覆盖前一条的合并结果。
- **IMPORT-OVERWRITE-ALL-STORES**：覆盖导入先清空全部仓库再写入，合并导入写入任何配置或仓库前先预读 `dbAllMovies()`，并在导入含 `notes` 时预读 `dbAllNotes()`、含 `fav_actresses` 时预读 `meta.fav_actresses`、含 `fav_filter_presets` 时预读 `meta.fav_filter_presets`、含 `actor_links` 时预读 `meta.actor_links`、含 `fav_entities_v1` 时预读 `meta.fav_entities_v1`、含 `maker_custom_logos_v1` 时预读 `meta.maker_custom_logos_v1`、含 `actor_avatar_prefs_v1` 时预读 `meta.actor_avatar_prefs_v1`（任一读取失败中止导入，同键备注按 `updatedAt` 去重比较，筛选组合经 `mergeFilterPresetsStores` 按 `id`/`updatedAt` 合并，演员关联经 `mergeActorLinksStores` 按并查集传递闭包合并，五类关注实体经 `mergeFavEntitiesStores` 按类别与标识取并集，自定义片商图标经 `mergeMakerCustomLogosStores` 按 `updatedAt` 取新，自选演员写真偏好经 `mergeActorAvatarPrefsStores` 按 `updatedAt` 取新；可重建的 `maker_logo_cache_v1`、`official_tags_dict_v1`、`gfriends_actor_index_*` 与 `jhs_prev_` 均排除出导出与导入）；`importJSON` 必须在全部主要仓库写回成功后才调用 `restoreAllConfig` 恢复个性化配置与云端设置；`FAV_STORES_META` 与 `getStoreSummaryText` 作为六个仓库的摘要定义由 `#panel-data`、`#btn-data-clear` 与 `doImport` 共享，并与 `clearAll`、覆盖导入清空列表和 `getBackupDataObject` 的六仓库范围保持一致。否则还原后留下与备份不一致的数据、写库失败却改写本机配置、确认文案遗漏仓库，或在读取异常时继续覆盖写出。
- **GALLERY-SET-REBUILD**：批量写入画廊（`dbPutGalleries`）后调用一次 `dbAllGallery()`，由它的包装重建 `collectedSet`。否则详情页和灯箱的收藏按钮显示导入前的状态。

### 凭据与备份安全

- **CRED-NEW-KEY-REGISTER**：新增凭据要同时加入 `SECRET_CREDENTIAL_KEYS`、`collectAllConfig` 的含凭据分支和 `restoreAllConfig` 的非空覆盖逻辑（当前涵盖 Git、WebDAV、移动端令牌及选填 DMM API 的 `javdb_dmm_api_id` / `javdb_dmm_affiliate_id`）。否则启动迁移漏掉旧明文，或者凭据被默认导出、被空值覆盖。（[ADR-0009](docs/adr/0009-credentials-in-gm-storage.md)）
- **CRED-GM-NO-SILENT-FALLBACK**：`hasGmSecretStore()` 为真时，若 `GM_setValue` 抛异常，`secretSet` 必须返回 `false`、仅打印键名日志并提示保存失败，严禁静默降级写入 `localStorage`；仅在 `!hasGmSecretStore()` 时允许回退。`showLoginModal`、DMM 凭据保存与 `restoreAllConfig`（含 WebDAV/Git 成组提交）须校验 `secretSet` 返回值，凭据写入失败或后项写失败时回滚对应地址/用户名/前项凭据并在完成提示中显式告警，不返回静默成功。否则凭据在宿主同源存储泄露、形成「新地址 + 旧凭据」错配，或写入失败却伪装成功。（[ADR-0009](docs/adr/0009-credentials-in-gm-storage.md)）
- **CLOUD-BACKUP-PATH-AUTH**：`WebDavClient` 解析列表（经 `decodeURIComponent` 后）与拼装路径时须通过 `isSafeCloudBackupFileName` 与分段校验拒绝 `.`、`..`、`/`、`\` 及控制字符；`GitBackupClient.isGitee` 须按 URL `hostname` 判断而非字符串包含，拉取 `download_url` 时仅允许 HTTP(S) 且只在与配置接口同源或从 `api.github.com` 跳往 `raw.githubusercontent.com` 时附带 `Authorization` 头。否则异常或被劫持的云端响应可借编码斜杠穿越备份目录或套取 Git 访问令牌。
- **CRED-NO-LOG**：凭据不进状态提示、错误提示和其他界面文本，界面上最多显示截断预览（如 `StatisticsCenter` 的 `tokenPreview`）。否则截图或错误反馈会泄露凭据。
- **BACKUP-EXCLUDE-CRED**：`collectAllConfig` 只在本机 `javdb_backup_include_auth === 'true'` 时写入 `auth`、`signature`、`webdav`、`git`、`dmmApi`，云端备份地址和用户名与凭据同进退。否则用户分享的备份文件会泄露凭据和私有服务的地址。
- **BACKUP-AUTH-FLAG-LOCAL**：`javdb_backup_include_auth` 不得加入 `SET_KEYS` 或 `restoreAllConfig` 的 `settings` 白名单。否则一份备份就能替用户打开开关，之后的导出和云备份都带上凭据。
- **SYNC-URL-CONFIRM**：备份修改云端备份地址、本机已有凭据而备份不带凭据时，`restoreAllConfig` 必须经用户确认才采用新地址，取消时整组保留本机配置。否则本机凭据会在下次同步时发往备份指定的服务器。
- **BACKUP-SETTINGS-WHITELIST**：`collectAllConfig` 与 `restoreAllConfig` 必须共享显式白名单 `getBackupSettingKeys()`（`SET_KEYS` 加上 `BACKUP_EXTRA_SETTING_KEYS`），不使用 `javdbEmby*` 前缀通配；`restoreAllConfig` 跳过 `null`/`undefined`/原型键与 `javdb_backup_include_auth`，并在恢复后同步 `CONCURRENCY` 与调用 `rebuildDetailPlayButton()`；凭据键和云端备份地址键不得加入该白名单。否则备份会漏掉必需设置项、混入敏感键或因原型键/未同步运行态而失效。
- **BACKUP-NO-PROTO-KEYS**：以备份内容为键的字典用 `Object.create(null)`，遍历备份对象的键时跳过 `__proto__`、`constructor`、`prototype`。否则恶意备份能污染 `Object` 原型。
- **BACKUP-CRED-NONEMPTY**：`restoreAllConfig` 只用非空字符串覆盖 `auth`、`signature`、`webdav.pass`、`git.token` 与 `dmmApi`（`apiId` / `affiliateId`）。否则不含凭据的备份会清空本机凭据。
- **CRED-INPUT-PURGE-MARK**：脚本清空凭据框只用 `markCredPurged`，取值用 `credInputValue`，回填用 `fillCredInput`，保存时跳过带 `data-purged` 的框。否则清空后的空框被当成用户输入保存，已存凭据被抹掉。
- **CRED-INPUT-PURGE-TIMING**：新增的凭据输入框（含 `#dmm-api-id`、`#dmm-affiliate-id`、`#t250-token-input`）要加进 `purgeCredentialsFromDOM` 的 id 列表，设置面板里的还要加进 `closeSettingsPanel` 的清空调用，`#top250-login-modal` 关闭与卸载时同样清空输入并解绑键盘监听。否则关闭面板、`beforeunload` 或搜索提交后凭据仍常驻 DOM，密码管理器会提示保存或自动填充。
- **TOP250-LOGIN-NO-PERSIST**：`#top250-login-modal` 的账号密码只交给 `loginAccount` 的这一次请求，只保存返回的令牌。否则 JAVDB 账号密码以明文留在本地。

## 三、JAVDB 账号、同步与榜单

### 清单、想看/看过标记与收藏女优同步

- **SYNC-WRITE-AFTER-FETCH**：同步先取得当前提交阶段需要的完整性，再提交本轮作品 diff；中途取消、登录失效、清单索引或标记页连续失败时，不写本轮作品 diff 和尚未取得的清单内容。`fetchAllListIndex` 成功后可能先删除旧 `favorited` 清单缓存，这是索引替换阶段的提前写入，不回滚，必须纳入取消与失败边界；若要保证整个同步无提前写入，应把这一步移到统一提交点。
- **SYNC-LOGIN-PAGE-ABORT**：同步入口先校验 `isJavdbUserLoggedIn()`，`throttledFetch` 读到登录页抛 `LOGIN_REQUIRED` 时中止整次同步，不得当作空结果收敛本地数据。否则会话过期后一次同步就会清空本地清单和标记。
- **LIST-FINALURL-CHECK**：改走 `/lists/{id}` 前必须经 `isSameListFinalUrl` 用路径边界正则（`(?:^|/)lists/{id}(?:/|$)`）确认 `_finalUrl` 仍是该清单，避免前缀碰撞；`fetchReviewVideos` 同样通过 `isSameReviewFinalUrl` 校验 `_finalUrl` 匹配预期标记页路径与 `star` 参数。否则私人清单被 302 到首页后，首页影片会被写成清单内容，或错误跳转污染标记同步。
- **LIST-SYNC-PROTECTED**：抓取失败、索引计数大于 0 但实抓为 0、或有分页缺口（含触及页数上限 `pageLimitLists`）的清单列入 `protectedListIds`，失败或异常空抓的清单保留本地原有 `scrapedCount` 与 `lastSynced`；全量同步整轮 0 部作品且本地有归属清单记录时直接中止删除仲裁；`fetchAllListIndex` 触及 50 页上限时返回截断标志，调用方将未出现在索引中的本地清单纳入 `protectedListIds` 并改用 `dbPutLists` 增量写回清单；部分同步只仲裁与选中清单有交集的记录，均不移除未覆盖清单的归属、不删除记录。否则没抓全、异常空响应或未选中的清单会被当作已移出，作品失去归属甚至被删除。
- **SYNC-DELETE-SKIP-NEWER**：`runSync` 删除分支跳过 `listSyncedAt`、`reviewSyncedAt`、`updatedAt` 晚于同步开始的记录；`syncReviewStatus` 在 `upsert` 写回与取消清除分支均保留 `reviewSyncedAt` 晚于 `syncStartAt` 的本地较新标记与评分，仅刷新列表页可见官方字段；`applyDetail` 与 `fetchAndSaveDetail` 同样以抓取起点时间戳保护同步期间的并发标记。否则其他标签页或拦截器在同步期间写入的数据会被旧快照回退或删掉。
- **LIST-SYNCEDAT-ON-CHANGE**：`runSync` 只在 `listIds` 集合实际变化时更新 `listSyncedAt`。否则每次同步都把全部作品的入库时间冲成同一时刻，「入库时间」排序失效。
- **REVIEW-PAGE-PARAM**：想看/看過列表翻页只用 `page=N`，不用 `cp`。否则拿「可播放」筛选参数 `cp=1` 当页码，抓到的不是下一页，结果残缺。
- **REVIEW-PAGE-LIMIT**：想看/看過列表翻页必须同时有 `REVIEW_PAGE_LIMIT` 上限、URL 归一化（`normalizeVisitedUrl`）与已访问 URL 去重，检测到翻页回路时返回 `truncated: true`。否则分页链接指回已抓页面时会无限请求或把回路截断当成完整抓取。
- **REVIEW-SYNC-TRUNCATED**：`fetchReviewVideos` 返回 `truncated`、或 `syncReviewStatus` 双列表均抓到 0 条但本地已有标记记录时只能增量写入或跳过清理；`findReviewNextPage` 保留 `base` 原有非 `page` 查询参数（如 `?star=N`），评分只在五个分桶都完整且记录 `reviewSyncedAt` 不晚于同步开始时才删除缺失项。否则超出上限、截断、空响应、翻页丢参或分桶失败的标记和评分会被当作线上已取消而删库。
- **SYNC-CLEAR-FIELD-KEEP-RECORD**：同步清理时，有清单归属、`customMeta` 或作品备注的记录（清单同步还包括有标记的记录）只清对应字段、不删记录，`userScore` 不算保留理由。否则纠错和备注失去挂靠的作品，或与孤儿清洗的规则不对称。
- **SYNC-BATCH-WRITE**：同步的批量写入和删除走 `dbPutMovies`、`dbBulkDelete('movies', …, 50)`。否则数千条逐条事务会卡住页面，单个大事务容易超配额回滚。
- **JAVDB-WRITE-ON-CLICK**：`updateCoverReviewStatus` 和 `remoteToggleFavorite` 向 JAVDB 提交前校验登录，响应发生重定向、落到登录页或不是 2xx 都按失败处理，成功后才改本地；`installListIntercept` 同样在请求发起瞬间捕获目标番号与页面上下文（并在响应到达时排除鉴权重定向及脚本自身带 `__embySkipIntercept` 的请求，避免跨页串写与双写）；`updateCoverReviewStatus` 仅从当前用户自己的删除链接或评价表单提取 `reviewId`（不使用宽松的 `/\/reviews\/(\d+)/` 兜底匹配），且所有清除 `reviewStatus` 的路径同步删除 `reviewId`。否则 302 伪成功、跨页串写、双写、误匹配他人评价 ID 或残留过期 `reviewId` 会损坏本地与线上状态。
- **FOLLOW-BREAKER-BASELINE**：关注熔断的基准用 `LAST_ONLINE_COUNT_KEY` 记录的纯数值线上演员数，与 `onlineIds` 同口径比较，且 `isCatastrophicDrop` 仅在 `!lastErr` 完整遍历下触发；仅当页面解析完整未熔断、且此前线上计数 `< 10` 时才信任空集收敛。否则中途报错被误判成骤降，或含名字与别名的本地集合、真实清空少量关注时行为失真。
- **FOLLOW-BREAKER-MERGE**：关注同步未完整、发生意外跳转、写入失败或熔断时只合并不覆盖，且不写 `LAST_SYNC_KEY`、`LAST_ONLINE_COUNT_KEY` 与批量清空 `uncollectedStarIds`；`FavoriteActressManager.sync` 对外返回结构化状态对象并在首页失败或读写库失败时直接抛错。否则改版、写库失败或断网会清空本地关注并把残缺计数写成下次熔断基准。
- **FOLLOW-IDB-META-SERIAL**：收藏女优集合存储在 IndexedDB `meta.fav_actresses`（启动初始化在 `init()` 内经 `ensureLoaded()` 完成 `localStorage` 旧键并集迁移且仅在 `dbSetMeta` 成功后删除旧键，满足 TOPLEVEL-NO-TDZ）；`persistFavSetWith` 在 `writeChain` 串行链内重读最新 `meta.fav_actresses` 基线并应用增量变更（同时校验 `resetGen`，使 `resetMemory()` / `reloadFromDb()` 后旧队列任务失效），`dbReadOk` 为假时拒绝覆写并抛错，`remoteToggleFavorite` 本地保存失败时同样抛错而不返回伪成功；`sync()` 维护在途单例 `syncPromise`、15s `AbortController` 请求超时与已访问 URL 去重回路守卫。否则并发或跨标签读写会互相覆盖、清库后残留队列会回写旧数据、挂起请求会卡死同步，或本地写失败时界面显示伪成功。
- **FOLLOW-SYNC-THROTTLE**：`autoSync` 开始前写 `LAST_ATTEMPT_KEY`，保持 24 小时成功间隔与 6 小时尝试冷却，关注列表翻页保持 1200ms 间隔和 300 页上限。否则失败后每次打开页面都会重爬全部关注，连续请求触发 Cloudflare 429/403 风控。
- **FOLLOW-STARID-CACHE**：内存 `starIdNamesMap` 映射遵循 MEMCACHE-CAPPED（上限 1000 条），`isLikelyStarId` 仅匹配纯数字或含小写字母混合的短 ID，排除纯大写或首字母大写的 ASCII 艺名。否则长期单页会话下映射无限增长，或把 `MINAMO` 等西文艺名误当 ID 跳过名称回退判定。
- **FOLLOW-ENTITY-GUARD**：五类实体关注镜像（`meta.fav_entities_v1`，由 `FavoriteEntityManager` 维护）与女优关注共用同源约束：网络同步前校验登录态，请求带 15s 超时与 `_finalUrl` 边界核验，翻页保持 1200ms 间隔、`maxPages = 100` 上限与已访问 URL 去重回路守卫，按类别维护 `javdb_fav_ent_online_count_{kind}` 熔断基准（未完整遍历或骤降时只合并不覆盖且不刷新基准），`autoSync` 保持 24 小时成功间隔与 6 小时尝试冷却，写盘经 `writeChain` 串行链与 `resetGen` 防止清库或重载后旧任务回写；站内总数对比上次增长经 `applyEntitySyncDelta` 累计 `prevSiteCount` / `newDelta` / `deltaAt`，打开对应实体页、点击外链或标为已读时清零。否则风控触发、会话过期或跨标签并发会导致五类关注被误清空、互相覆盖或新片提醒误报。
- **MAKER-LOGO-PUBLIC-CACHE**：`MakerLogoService` 仅从公开来源（内置映射、Wikidata `wbsearchentities`/`wbgetentities`、Wikimedia Commons、公开 Favicon 服务）匿名无 Cookie 读取片商图标，正缓存 30 天、失败冷却 24 小时（上限 500 条）写入可重建的 `meta.maker_logo_cache_v1`；自定义图标链接（`meta.maker_custom_logos_v1`）须经 `isSafeLogoUrl` 校验为 `http(s)`，图标降级只走 JS `error` 监听而不写内联 `onerror`。否则会把用户凭据外发、在严格 CSP 下被拦截或因重复查询触发限流。

### 排行榜与 TOP250

- **TOP250-ROUTE-SCOPE**：只接管 `/rankings/top`、`/rankings/playback`、`handleTop` / `handlePlayback` 入口和来源为排行榜的 `/plans`，不接管 `/rankings/movies`。否则日、周、月榜被劫持进 TOP250 面板，原生排行无法访问。
- **TOP250-HASH-CLEANUP**：在 `/rankings/movies` 上要去掉残留的 `#top250`，脚本入口和 `normalizeRankingHash` 两处都要做；`switchTab` 与 `normalizeRankingHash` 调用 `history.replaceState` 时须保留 `history.state`。否则 `buildHomeTabs` 按 hash 首屏切进 TOP250 面板，或丢失浏览器历史状态。
- **TOP250-REFERRER-PREFIX**：判断来源页是否为排行榜只能经 `isReferrerRankingPath` 对 pathname 做前缀匹配。否则从无关页面打开会员页也会被切到 TOP250。
- **TOP250-WEB-FIRST**：`fetchTop` 先走 `fetchOfficialTop`，网页失败且本地有令牌时才调 `fetchTopViaMobileApi`（传 `preferredChannel === 'api'` 且无令牌时返回未配置错误）；`fetchFullTop` 单次加载锁定同一通道，仅当第 1 页命中网页缓存且第 2 页起遭遇 `OfficialSessionError` 并且本地持有令牌时才从第 1 页整体重启改走 `'api'`，瞬态失败页则返回已取前序列表配合 `#t250-partial-banner` 重试并跳过 `syncTop250Details`。否则已登录网页的用户白耗令牌额度，或同一榜单混页产生缺漏与排名错位。（[ADR-0011](docs/adr/0011-top250-web-session-first.md)）
- **TOP250-403-STRICT-JWT**：移动端接口返回 HTTP 401 始终认定为 `JWTVerificationError`；返回 HTTP 403 时，只有 JSON 响应体明确携带 `JWTVerificationError` 动作或令牌/鉴权失效字段才认定为令牌失效，Cloudflare/WAF 等非 JWT 的 403 不得清除 `APP_AUTH_KEY`。否则遇到风控拦截会误删用户保存的有效令牌。（[ADR-0011](docs/adr/0011-top250-web-session-first.md)）
- **TOP250-TOKEN-CLEAR-JWT**：只有结果为 `JWTVerificationError`，或本地有令牌、`action` 不是 `OfficialSessionError` 且消息是令牌失效类错误时，才能 `secretRemove(APP_AUTH_KEY)`（含 `fetchFullTop` 第 2 页起及 `syncAllTop250` 分页触发时同步 `updateAuthBadge()`）。否则网页会话过期或网络波动时用户保存的令牌被静默清空，或后续分页失效后仍残留过期令牌状态。（[ADR-0011](docs/adr/0011-top250-web-session-first.md)）
- **TOP250-LOAD-SEQ**：`loadData` 与 `syncAllTop250` 在每次 `await` 之后检查 `enabled && currentContainer`，`loadData` 写 DOM 或 `cachedMovies` 之前额外核对 `mySeq === top250LoadSeq`。否则迟到的旧回包覆盖当前榜单，或关闭皮肤后继续向已卸载面板写入 DOM。
- **TOP250-FETCH-RELEASE**：`isFetching` 必须在 `finally` 无条件释放，并在 `top250ReloadPending` 为真时重新加载。否则过期加载让面板永久停在加载中，加载期间的切换被丢掉。
- **TOP250-ABORT-SYNC**：每个改变榜单、离开 TOP250 标签或 `Top250ViewManager.unmount()` 的入口都要先调用 `abortSync`，且 `syncTop250Details` 须冻结当次 `boardAwardName`。否则旧榜单同步在切换或关皮肤后继续发请求，并把旧排名按新榜单名写进卡片和缓存。
- **TOP250-WRITEBACK-SCOPE**：榜单数据只写 `javdb_top250_cache`，且 `cacheMovieDetail` 写入前剥离全部收藏库用户资产字段（`listIds`、`reviewStatus`、`reviewSyncedAt`、`userScore`、`reviewId`、`customMeta`、`notes`、`customCover`、`views`、`listSyncedAt`、`addedAt`），`loadData` 合并独立缓存时同样剥离历史残留用户字段；只有经 `FAV.dbGetMovie` 实时重读确认当前仍在清单或带想看/看过标记的作品才写回收藏库，回写时构造经 `stripHost` 剥离域名的浅拷贝写入 `movies`（不修改 `javdb_top250_cache` 里的完整地址），且以最新库记录为基底保留全部实时用户资产字段。否则未收藏作品或已删资产会从独立缓存回流，后台榜单同步会覆盖并发用户资产，或缓存和收藏库各自的路径契约被破坏。（[ADR-0002](docs/adr/0002-ranking-cache-separate-db.md)、[ADR-0023](docs/adr/0023-relative-image-paths.md)）
- **SYNC-RATE-LIMIT-HALT**：`syncTop250Details` 与 `processScoreQueue` 共享 `topSyncCooldown` 5 分钟冷却，任一方遇到 429、403 或 Cloudflare 挑战必须立即中止并清空评分补抓队列。否则持续请求或并行入口继续补抓可能导致 IP 被封。

### 拦截墙改道与播放站

- **PLANS-GUARD-NO-TDZ**：`/plans` 守卫按 TOPLEVEL-NO-TDZ 处理，尤其核对 `PLUGIN_REGISTRY` 及 `isPluginEnabled`、`isJavdbVipUser` 的依赖均声明在守卫之前。否则首次安装访问 `/plans` 时触发 TDZ `ReferenceError`，脚本在该页整体中断。（[ADR-0012](docs/adr/0012-plans-wall-early-redirect.md)）
- **PLANS-REDIRECT-OPT-IN**：守卫只在皮肤开启（`enabled`）、`isPluginEnabled('reviewListInfinite')` 为真且 `isJavdbVipUser()` 为假时跳转，`reviewListInfinite` 在 `PLUGIN_REGISTRY` 里保持 `default: false`。否则关闭态、会员和没开启功能的用户被带离会员页，违背关闭态零介入。（[ADR-0012](docs/adr/0012-plans-wall-early-redirect.md)）
- **PLANS-LTX-FIRST**：LTX 识别只用 `isLtxRouteText`，顶层守卫与 `checkRouteChange` 共用，并且排在 TOP250、热播判断之前。否则两处规则分叉或顺序颠倒，LTX 来源被送进 TOP250 或热播接管页。（[ADR-0012](docs/adr/0012-plans-wall-early-redirect.md)）
- **PLANS-REFERRER-ANCHORED**：判断来源是否为排行榜只能用 `isReferrerRankingPath` 或 `isRankingPathText`（按 URL `pathname` 锚定开头），不得对 `document.referrer` 做子串匹配。否则从 `/topics/...` 等含 top 字样的页面进入 `/plans` 会被误跳到榜单。（[ADR-0012](docs/adr/0012-plans-wall-early-redirect.md)）
- **PLANS-NO-FALLBACK**：LTX、TOP250、热播都不命中时不跳转。否则用户主动打开的会员购买页被强行带走。（[ADR-0012](docs/adr/0012-plans-wall-early-redirect.md)）
- **PLANS-REDIRECT-REPLACE**：改道必须用 `location.replace`，守卫里跳转后立即 `return`。否则 `/plans` 留在历史里，后退时再次落到 `/plans` 又被跳走，后退键失效；不 `return` 则皮肤会在即将被替换的页面上继续初始化。（[ADR-0012](docs/adr/0012-plans-wall-early-redirect.md)）
- **PLANS-REDIRECT-NO-LOOP**：重定向目标必须是非会员可访问、且不在 `/plans` 下的地址。否则目标被服务端再次 302 回 `/plans` 时，LTX 分支会因来源仍带 LTX 特征而反复命中，形成重定向循环。（[ADR-0012](docs/adr/0012-plans-wall-early-redirect.md)）
- **PLANS-HOST-MARKER-SYNC**：改 `handleTop` / `handlePlayback` 标记时，同步修改守卫的跳转地址和 `hookNativePage`、`checkRouteChange`、`applySkin` 里的识别条件。否则用户落在没有被接管的原生高级搜索页。（[ADR-0012](docs/adr/0012-plans-wall-early-redirect.md)）
- **PLANS-SPA-INTENT-AND-PREV**：站内 SPA 跳转到 `/plans` 时，`resolvePlansRedirectTarget` 在 `isSpa: true` 下必须使用 `opts.prevHref` 与单次短时效点击意图（`PLANS_INTENT_KEY`，经 `onPlansIntentClick` / `recordPlansRedirectIntent` 写入并在 `consumePlansRedirectIntent` 消费），不得读滞后的 `document.referrer`；未拦截到的非目标点击、关闭皮肤、`reviewListInfinite` 关闭或 VIP 账号须清除 `PLANS_INTENT_KEY`，且 `Top250ViewManager.hookNativePage` 对 `/plans` 的接管同步检查 `isPluginEnabled('reviewListInfinite') && !isJavdbVipUser()`。否则 SPA 下误用旧引荐页、历史榜单点击污染正常访问会员页，或在关闭/VIP 状态下被强行劫持。（[ADR-0012](docs/adr/0012-plans-wall-early-redirect.md)）
- **VIP-BADGE-SCOPE**：`isJavdbVipUser` 在 `isJavdbUserLoggedIn()` 不为真时一律返回 `false`，已登录时只在用户菜单区找会员徽章，并跳过位于 `a[href*="/vip"]`、`a[href*="/plans"]` 内的元素。否则非会员顶栏的「购买/升级 VIP」推广链接被当成会员徽章，守卫对非会员失效。
- **VIP-OVERRIDE-MANUAL**：脚本不得写入 `javdb_is_vip`，它只是会员徽章识别失败时由用户手动设置的覆盖。否则一次误判被持久化，这个非会员账号之后再也不会被守卫改道，用户也看不出原因。
- **SITE-CONFIG-STRUCT-SANITIZE**：`getPlaySiteConfigs`、`getInfoSiteConfigs`、`getPreviewSiteConfigs` 与 `restoreAllConfig` 必须经 `sanitizeSiteConfigs` 对数组项做结构、必需字段与类型清洗（非空备份数组全部无效时保留本机配置），而协议安全继续按 ADR-0039 留在 `buildSitePlayUrl` / `safeHref`（保留可保存/导入测试用模板）。否则损坏配置会让渲染崩溃，或错误放行空壳站点覆盖已有列表。（[ADR-0039](docs/adr/0039-editable-site-templates.md)）
- **PLAY-URL-SAFE**：播放站和信息站 URL 只能由 `buildSitePlayUrl` 生成（变量先 `encodeURIComponent`，结果过 `safeHref`），不得把模板直接拼进 `href` 或 `data-play-url`。否则自定义或备份导入的 `javascript:` 模板在用户点击时以 JAVDB 页面权限执行。（[ADR-0039](docs/adr/0039-editable-site-templates.md)）
- **SITE-TPL-VARS**：站点模板变量为 `{code}`、`{code_lower}`、`{code_upper}`、`{fc2_id}`，新增变量必须在 `buildSitePlayUrl` 里实现并编码；模板含 `{fc2_id}` 但番号不是 FC2 时 `buildSitePlayUrl` 返回 `'#'`，带 `fc2Only` 或 `{fc2_id}` 模板的信息站在 `buildInfoSitesHtml` 对非 FC2 作品自动隐藏，且 `sanitizeSiteConfigs` 持久化并自愈预设 `fc2Only`。否则占位符原样留在 URL 里、站点搜索落空或非 FC2 作品露出 FC2 专属死链。
- **PLAY-SITE-ID-STABLE**：预设播放站或信息站换域名时，改 `DEFAULT_PLAY_SITES` / `DEFAULT_INFO_SITES` 并在 `getPlaySiteConfigs` / `getInfoSiteConfigs` 里加旧域名迁移，不换 `id`。否则老用户保存的副本继续用失效域名；换了 `id` 则旧条目成为设置页删不掉的孤儿，新条目又以启用状态出现。（[ADR-0039](docs/adr/0039-editable-site-templates.md)）
- **PLAY-CHECK-NO-COOKIE**：片源检测的 `sendProbe` 只发 GET，URL 只由 `buildSitePlayUrl` 用番号生成，请求头只设 `Accept`，不附加 JAVDB Cookie、凭据或 `Referer` / `Origin`。否则账号信息或伪造的来源被发给二十多个第三方站点，违反第三方服务规则。
- **PLAY-CHECK-QUEUE**：详情页片源检测只经 `runCheckQueue` 的有界队列执行，并发与其他后台任务隔离，不得直接对全部启用站点并发探测。否则一打开详情页就产生不受控的第三方请求。具体并发值可按限流和响应情况调整，但要验证弱网下的等待时间。
- **PLAY-CHECK-BADGE-ONLY**：`checkSiteAvailability` 的结果只用来更新菜单项的 `.emby-site-status` 徽标，不得据此隐藏站点或改变主按钮和跳转地址。否则一次网络抖动或站点页面改版造成的误判，会让可用站点从菜单里消失。
- **PLAY-CHECK-NEG-CACHE**：`siteAvailabilityCache` 中无片结果最多缓存 1 分钟，网络错误和超时（`status` 为 0）不缓存。否则一次超时让可用站点在整个页面会话里显示 ✕。
- **PLAY-CHECK-STRICT-MATCH**：片源可用性解析不得凭通用页面容器或 `<script>` 内文判断有片；以 Jable 为例，须通过 `evaluateJableHtml` 先剥离 `<script>`/`<style>`/`<noscript>` 后排除明确无片与 404 提示，再校验卡片标题/链接或详情页主标题精确命中目标番号（`strictCodeRegex`）。否则空搜索页、侧栏关联影片或脚本文案会导致假阳性 ✓。

### Rails 会话、登出与 CSRF/Referer

- **AUTH-ROUTE-EARLY-RETURN**：鉴权路由正则（`isAuthRoute` 覆盖 `/login`、`/user_sessions`、`/users/sign_in`、`/users/sign_up`、`/users/new`、`/users/password`）命中时，入口必须在任何 DOM 注入、样式、观察器、网络拦截和凭据迁移之前 `return`；开启态下 SPA 导航进入鉴权路由时在 `checkRouteChange` 里触发刷新交回入口守卫。否则登录、注册、找回密码页的原生表单和验证码会话会被干扰。
- **NO-DOC-REFERRER-POLICY**：不得注入 `<meta name="referrer">` 或以任何方式修改文档级 Referrer Policy，残留的 `no-referrer` meta 要删除。否则全站非 GET 请求不带 Referer、`Origin` 为 `null`，CSRF 校验失败、会话被重置，登录陷入 `/login` 循环。（[ADR-0014](docs/adr/0014-element-level-no-referrer.md)）
- **CAPTCHA-KEEP-REFERER**：元素级 `no-referrer` 必须跳过 `.rucaptcha-image` 以及 `#rucaptcha` 内的图片。否则验证码请求失去同源 Referer，用户可能无法登录。（[ADR-0014](docs/adr/0014-element-level-no-referrer.md)）
- **REFERRER-SCAN-ADDED-ONLY**：`ensureImageNoReferrer` 只在皮肤开启时运行（启用时全量扫描，观察器回调里只对 `addedNodes` 中的元素节点扫描），写入前保存 `data-emby-no-ref` 与 `data-emby-orig-ref` 并在 `removeEmbyDOM` 还原原生 `referrerpolicy`。否则长列表卡顿，关闭态也会改动原生图片属性或残留状态。（[ADR-0014](docs/adr/0014-element-level-no-referrer.md)）
- **LOGOUT-KEEP-UJS-ATTRS**：`buildAccountMenuHtml` 复制原生账户菜单项时必须保留 `data-method`、`data-confirm`、`rel`。否则带方法的链接退化成普通 GET，登出变成服务端不认的 GET `/logout`。
- **LOGOUT-NO-GET**：登出只能经原生 UJS 节点或带 `_method=delete` 与 `authenticity_token` 的 POST 表单发出，不得用 GET 跳转 `/logout`。否则服务端只 302 到 `/login`，会话仍在，刷新或开关皮肤后又是登录态。
- **LOGOUT-NATIVE-IN-NAVBAR**：查找原生登出节点的选择器必须限定在 `nav.navbar` 内（覆盖 `/logout`、`/sign_out` 及多语言登出链接）；触发兜底表单时保留对应 action 路径并要求存在有效 `meta[name="csrf-token"]`。否则会选中抽屉自己的登出链接陷入循环确认，或在无可用通道时静默失败。
- **LOGOUT-STOP-PROPAGATION**：`.emby-logout-action` 的点击处理必须同时调用 `preventDefault` 和 `stopPropagation`。否则页面 UJS 的委托监听会按抽屉链接上保留的 `data-method` 再提交一次，确认和请求都重复。
- **LOGOUT-PURGE-TOKEN**：登出确认后、必须先确认存在可执行的服务端注销通道（`nav.navbar` 原生登出链接或 CSRF 令牌），再删除 `jb_saved_username`、`jb_appAuthorization`，并经 `secretRemove('jhs_appAuthorization')` 清除移动端令牌。否则在缺失令牌或原生链接不可用时会误删本地凭据却未登出，或登出后令牌仍留在 GM 存储。
- **UJS-CONFIRM-ATTR-SWAP**：代点原生链接需要跳过 `data-confirm` 时，只能在 `click()` 前移除属性、在 `finally` 里恢复，不得改用覆写 `window.confirm`。否则覆写在油猴沙箱里不生效、原生确认照弹；不恢复属性则用户之后直接点原生按钮时失去确认保护。

### LTX 专区

- **LTX-LIST-ONLY**：`LtxIndexManager` 只请求 `TAG_PATH`（`/tags?c7=390`）的分页列表，不请求 `/v/` 详情页或其他页面（`sync` 入口及翻页循环中同时检查 `enabled && isPluginEnabled('ltxFeature')`）。否则后台巡检会写进用户的浏览历史，或在停用插件后继续发出翻页请求。（[ADR-0034](docs/adr/0034-ltx-local-index-from-tag-list.md)）
- **LTX-SKIN-GATED**：`ensureFresh` 及其延迟 `idleTimer` / `requestIdleCallback` 回调、`updateNativeFilterButton` 与 `FAVUI.syncLtxPluginUI` 都须检查皮肤开启与 `ltxFeature`（`sync` 与 `ensureFresh(true)` 启动前先取消排队中的 `idleTimer`）；`LtxViewManager.teardown` 与 `FAVUI.syncLtxPluginUI` 在关闭皮肤或停用 `ltxFeature` 时清理样式、筛选态与 `#efav-ltx-btn`，并刷新瀑布流。否则首次安装、皮肤默认关闭或停用插件时仍残余样式、按钮、过滤类或迟到同步请求。
- **LTX-BG-NO-FORCE**：后台巡检只调用 `sync(false)`，`sync(true)` 只留给滑轨的 `.jhs-ltx-refresh-btn`。否则每 6 小时都重爬全部分页，请求从 1 次涨到几十次。（[ADR-0034](docs/adr/0034-ltx-local-index-from-tag-list.md)）
- **LTX-INCR-CAP**：`/tags?c7=390` 按发行日期倒序排列，常规增量巡检最少扫描 `RECENT_SCAN_MIN_PAGES`（6 页）且上限随 `seenMaxPage` 动态取 `Math.min(seenMaxPage, 15)`，超过近期窗口且已命中重叠并连续 2 页无新增时停止；`fullTs` 超过 7 天周期、首次建库、手动刷新或 `needsFull` 时走全量分支并与既有索引并集合并（骤缩守卫对比最近标签页基线 `tagCount`）。翻满 15 页上限（且站点还有后续分页）或中途出错仍未命中旧索引时，保留旧 `ts` 不推进并写入 `needsFull: true` 与冷却时间戳（期间保留既有 `cached.ids` 不提前覆盖存储）。否则要么被第 1 页预售片提前截断漏收新片、要么丢失超出站点 60 页上限的历史条目。（[ADR-0034](docs/adr/0034-ltx-local-index-from-tag-list.md)）
- **LTX-SEED-TS-ZERO**：首次建库时第 1 页写入的种子索引必须带 `ts = 0`。否则下一次巡检把种子当成完整索引只做增量，第 1 页以后的作品永远不会入库。
- **LTX-FORCE-NO-EARLY-WRITE**：强制刷新且已有旧索引时，第 1 页只与旧索引合并后交给界面预览，不写存储，全部分页拉完后才写入。否则拉取期间存储和界面上的收录数会从上千跳回几十。
- **LTX-FAIL-COOLDOWN**：同步失败（第 1 页为空、`NEED_AUTH` 或其他异常）都持久化记录 `lastFailAt`，`ensureFresh` 及其延迟回调均在 `FAIL_COOLDOWN` 内不再请求。否则未登录用户每次路由变化或定时器触发都会请求一次标签页并被重定向到登录页。
- **LTX-NEED-AUTH-ABORT**：`fetchTagPage` 识别到登录或会员重定向时抛出 `code = 'NEED_AUTH'` 的错误，`sync` 遇到它中止整次同步、不写最终索引。否则登录页解析出的空结果或残缺结果会覆盖已有索引。
- **LTX-SYNC-SINGLETON**：所有同步都经 `syncPromise` 单例，同步进行中再调用 `sync` 直接返回同一个 Promise。否则并发的全量同步重复请求，结果互相覆盖。
- **LTX-VFT6-PASSTHROUGH**：`ltxInPageFilter` 或 `ltxFeature` 关闭时，`initClickGuards` 对 `vft=6` 链接的点击直接返回，不调用 `preventDefault`；关闭 `ltxInPageFilter` 时同步调用 `LtxViewManager.resetFilter()` 解除已激活的页内筛选。否则会员或关闭页内筛选的用户进不了官方 LTX 页面，或停用后列表仍停留在过滤隐藏态。
- **LTX-FILTER-SCOPE**：`toggleFilter` 切换 `jhs-ltx-only` 时跳过 `#emby-favorites-panel`、`#emby-top250-panel` 内的列表和 `#recommend-container`。否则这些独立渲染的区域被一起过滤成空面板。
- **LTX-FILTER-MASONRY**：切换 `jhs-ltx-only` 后调用 `WaterfallEngine.refresh()`，`WaterfallEngine` 的 `visibleItems` 保持排除非命中卡片，隐藏规则保持覆盖 `.emby-masonry` 选择器。否则瀑布流留下被隐藏卡片的空位，或隐藏不生效。
- **LTXLIB-LINK-ONLY**：ltxlib 只以新标签外链（`rel="noopener noreferrer"`）和番号信息站点模板的形式出现，脚本不向它发任何请求。否则引入未审计的第三方依赖，并可能把用户信息发给第三方。
- **LTX-SPA-FILTER-RESET**：`checkRouteChange` 在站内换页时必须调用 `LtxViewManager.resetFilter()` 清除 `filterActive`、`.movie-list.jhs-ltx-only` 与按钮激活态。否则上一页开启「只看 LTX」后切换路由，过滤隐藏态会跨页面残留。
- **LTX-DETAIL-INDEX-ONLY**：`LtxViewManager.enhanceDetailPage` 先经 `LtxIndexManager.harvestDetailDoc` 识别并收获详情页官方 `c7=390` 标签，再与 `LtxIndexManager.isLtx(slug, code)` 合并判断类别高亮与通用「破解/流出」磁力行标注；明确含独立 `LTX` 词元（`isExplicitLtxText`）的磁力行允许直标 `.jhs-ltx-magnet-badge`，提取文本时须跳过已注入的 `.jhs-ltx-magnet-badge` 以保证幂等，未命中行清理既有残留类与徽章。否则普通有码影片的「破解」磁力或普通标题子串会被误标，或已上传独立 `LTX` 磁链的作品缺少专属标记。

## 四、皮肤生命周期与原生页面

### SPA 路由与皮肤生命周期

- **ROUTE-HOOKS-PERMANENT**：路由监听（`popstate`、`turbolinks:load`、`turbo:load`）与 history 包装只在 `observeMutations` 里注册一次并常驻，皮肤相关分支在 `checkRouteChange` 内按 `enabled` 判断，开关皮肤时不解绑也不重新注册。否则解绑后原生模式功能不再响应换页，重复注册会让每次换页重建多次。（[ADR-0008](docs/adr/0008-route-events-history-wrap.md)）
- **HISTORY-HOOK-ONCE**：`history.pushState` / `replaceState` 只经 `window.__embyHistoryHooked` 守卫包装一次，包装函数先调用原函数并原样返回结果。重复包装会多次触发检查，吞掉返回值或抛错会破坏页面自身的导航。（[ADR-0008](docs/adr/0008-route-events-history-wrap.md)）
- **ROUTE-PAGEKEY-NO-HASH**：`pageKey` 只比较 `location.pathname + location.search`。把 hash 算进去后，Fancybox 打开预览和 `switchTab` 写入页签 hash 都会被当成换页，整页重建并丢失详情页预览区。（[ADR-0008](docs/adr/0008-route-events-history-wrap.md)）
- **BOOT-SINGLE-INIT**：文件末尾只有 `document.readyState === 'loading'` 分支可以执行轻量预守卫，分支外只调用 `init()`。否则 `document-idle` 下这些初始化会与 `init` 重复执行，造成双份注入和重复写库。
- **ENTRY-IDEMPOTENT**：会被 `init`、`restructureCurrent`、`checkRouteChange` 重复调用的入口必须幂等，重复调用不应重复注入、重复绑定监听或产生额外写入；`FAV.passiveCollect` 的去重窗口见 PASSIVE-DEDUPE-COOLDOWN。否则同一详情页一次加载会出现双份结构与重复采集。
- **GLOBAL-LISTENER-ONCE**：常驻无解绑的全局监听只用标记绑定一次（如 `window.__embyHistoryHooked`、`slashSearchBound`），回调里按 id 实时查询目标节点并按 `enabled` 门控；仅皮肤期间生效的全局监听（`bindRankingClickGuard`/`unbindRankingClickGuard`、`dfBindMouse`/`dfUnbindGlobalListeners`、`ReviewListInfiniteManager.teardown`、`WhatslinkVerifier.close`、`DetailVideoPreview.destroy`、`FAVUI.teardownGalleryCollect`）须在 `removeEmbyDOM` 成对解绑并在 `applySkin(true)` 重新绑定。否则反复开关会累积监听、泄漏关闭后 DOM 引用或让事件在关闭态误触发。
- **MORPH-MASK-FINALLY**：`setEnabled` 的过渡遮罩要在 `finally` 中注册移除，并保留 1200ms 兜底。否则 `applySkin` 抛异常时 `emby-morphing` 残留，全屏遮罩盖住页面。
- **DETAIL-REBUILD-VIA-ROOT**：详情页重建必须经 `buildDetailRoot`，由它先调用 `removeDetailDom` 还原预览节点。否则换页后预览节点引用指向游离节点，新页面的预览图不会搬进 Emby 布局。
- **SOFT-HIDE-VISIBILITY-ONLY**：`.emby-hide-soft` 必须使用 `visibility: hidden`（不得用整块 `opacity: 0` 配 `html.emby-native-overlay-open .emby-hide-soft { opacity: 1 }` 恢复），仅对内部激活的 `.dropdown.is-active .dropdown-menu`、`.modal.is-active` 及其子层覆写 `visibility: visible; pointer-events: auto;`。否则打开「存入清單」等原生弹窗并滚动页面时，被压成 0×0 的原生 `div.video-meta-panel` 会整块显现并错位叠压正文。
- **LIST-NEWTAB-REVERSIBLE**：`ListCardNewTabManager` 仅在皮肤开启且 `listOpenNewTab` 开启（默认关闭）时对未自带 `target="_blank"` 的列表卡片链接写入 `target="_blank"` 与同源 `rel="noopener"`（不加 `noreferrer`），写入前须保存 `data-emby-orig-target` / `data-emby-orig-rel` 并在关闭插件或 `removeEmbyDOM` 时无损还原。否则默认或关闭态会改变原生导航行为、误删原生 `_blank` 或在关闭皮肤后残留属性。
- **INFINITE-SNAP-SANITIZE-RESTORE**：`InfiniteScrollManager` 与 `InfiniteScrollSnapshot` 仅将未增强的原始 `.item` / `.pagination` HTML（在 `ensureImageNoReferrer` 与增强改写前采样）与轻量视口锚点分离写入 `sessionStorage`（`jhs_inf_snap_v1_*` / `jhs_inf_pos_v1_*`，受 `TTL_MS`、`MAX_ROUTES`、`MAX_ROUTE_CHARS`、`MAX_TOTAL_CHARS` LRU 约束）；恢复前必须经白名单 `sanitizeEl` 清洗并跳过服务端首屏已有重复项，且仅在 `back_forward`、`popstate` 或 `turbolinks/turbo:visit` 的 `restore` 返回时还原，在 `reload`/`navigate` 时清除旧快照；瀑布流下须经 `WaterfallEngine.layoutNow`（临时加 `.emby-masonry-instant` 抑制 250ms 过渡并在 `finally` 移除前提交计算样式）同步排布，且 `computeRestoreTargetY` 在瀑布流下直接解析目标 `translate3d` 纵坐标再对齐锚点，同时在用户主动交互时立即撤销稳态对齐；`InfiniteScrollManager.stop()` 必须解绑全部新增监听、断开临时 `ResizeObserver` 并还原 `history.scrollRestoration`。否则恢复后会把 `blob:` 死图或未清洗 DOM 注入页面、重复卡片、因 `transform` 过渡插值读到顶部起点导致滚动落回页顶、与用户抢滚动条，或在刷新/关闭皮肤后残留旧进度与全局监听。

### DOM 观察器与递归守卫

- **MO-TWO-STAGE-FILTER**：全局观察器进入重建前，必须先经 `allInsideSkinChrome` 与 `hasRelevantPageMutation` 两层过滤并防抖。否则每批 DOM 变化都会整页重建，无限滚动和长列表明显卡顿。详情页与其他页面的等待窗口按交互时延与重建成本调整，不通过取消过滤来追求即时刷新。（[ADR-0006](docs/adr/0006-childlist-observer-region-filter.md)）
- **MO-REBUILD-TRYCATCH**：观察器防抖回调里的重建保持 `try/catch` 包裹。否则一处异常会中断之后所有自愈，页面越用越不对，只有刷新才能恢复。
- **MO-LOCAL-SELF-FILTER**：局部观察器的回调要先排除落在脚本自身结构内的变化，再防抖处理（如 `setupReviewRefresh` 跳过 `#emby-detail-root`、`.emby-action-row`、`.emby-circle-btn` 内的变化）。否则脚本刷新按钮引起的变化会再次触发回调，形成自激循环。
- **MO-LOCAL-DISCONNECT**：局部观察器（如 `reviewRefreshObserver`）必须在 `removeDetailDom` 和 `removeEmbyDOM` 中断开并置空。否则换页或关闭皮肤后旧观察器继续运行，回调指向已删除的节点。
- **MO-SCAN-ADDED-ONLY**：观察器回调对新增内容只处理新增子树，不在每批变化里对整个文档做 `querySelectorAll('body *')` 一类的全表扫描；`sanitizeSearchInputs` 在跳过 `allInsideSkinChrome(muts)` 之后仅扫描去除了卡片内注入控件（`SKIN_INJECTED_CHILD_SEL`）的 `addedRoots`（且经 `collectMatchedTargets` 兼容根节点自身命中）；必须兜底全页扫描时要有节点预算并且每个路由只跑一次（如 `hideJavdbAnnouncement` 的 `TreeWalker` 预算与 `announceFallbackDone`）。否则长列表页每批变化都要遍历全页或触发自观测回环。

### 首次运行零侵入与搜索框防误填

- **SKIN-ACTIVATION-STRICT**：皮肤激活判定只能是 `localStorage.getItem(STORAGE_KEY) === '1'`，`setEnabled` 只写入 `'1'` 或 `'0'`。改成宽松判定后，首次安装（键不存在）就会接管原生界面。（[ADR-0017](docs/adr/0017-skin-opt-in-strict-activation.md)）
- **OFF-STATE-ZERO-INJECT**：关闭态除切换按钮 `#javdb-emby-toggle` 和它的样式 `#javdb-emby-toggle-css` 外，不得向原生页面注入皮肤样式 `#javdb-emby-skin`、字体 `<link>`、`emby-skin` 类、顶栏、面板、弹窗、提示条（`showToast` 在 `!enabled` 时直接返回）或触发任何导航拦截与 DOM 改写（`attachCard3D`、`ReviewListInfiniteManager`、`injectMagnetVerifyButtons`、`autoBlockJavdbTranslate`、`tryAgeGate`、`sanitizeSearchInputs`、`ensureImageNoReferrer` 等均在 `!enabled` 时跳过）。否则首次安装或关闭皮肤的用户看到的不是原生页面。（[ADR-0017](docs/adr/0017-skin-opt-in-strict-activation.md)）
- **OFF-STATE-FEATURE-REGISTER**：关闭态仅允许运行不改动原生 DOM 且不劫持导航的后台采集与同步钩子（例如 `FAV.passiveCollect`、`FAV.installListIntercept` 在详情页经 `syncSaveListModalObserver` 直接挂载、`FAV.syncListMeta` 与 `FavoriteActressManager` 后台同步/采集；`emby-notes-changed` 等界面监听在 `!enabled` 时直接返回），新增任何关闭态运行项须登记进代码地图本节的关闭态清单；已知关闭态例外为 `JavdbAppCoverService`（仅在非首次安装——即 `STORAGE_KEY` 或 `javdb_plugin_javdbAppCover` 非空——且 `javdbAppCover` 开启时于非鉴权原生页面继续替换无水印封面），以及运行时关闭例外——无限滚动在关皮肤前已追加的卡片与分页条（#72）。否则关闭态对原生页面产生未登记的 DOM 或行为改动，或空转观察整棵 `document.body`。（[ADR-0017](docs/adr/0017-skin-opt-in-strict-activation.md)）
- **OFF-STATE-HOTKEY-GATED**：在关闭态也会绑定、关闭皮肤时不解绑的 `document` 级按键处理（如 `bindSlashSearchShortcut`），必须先检查 `<html>` 带 `emby-skin` 类，再调用 `preventDefault`。否则关闭态下用户在原生页面按的快捷键（如 `/`）会被脚本吞掉。
- **SEARCH-INPUT-HARDEN-ON-CREATE**：脚本新建的搜索或过滤输入框，要在创建它的 HTML 里写全 `type="search"`、`role="searchbox"`、带 search 语义的 `name`、`autocomplete="off"`、`autocorrect="off"`、`autocapitalize="none"`、`spellcheck="false"`、值为 `true` 的 `data-lpignore`、`data-1p-ignore`、`data-bwignore`，以及 `data-form-type="other"`，并让 `sanitizeSearchInputs` 的选择器能命中它；筛选弹窗挂载后还要调用 `sanitizeSearchInputs(mask)`。否则 Chromium 和密码管理器扩展会把它当成用户名框，回填已保存的 JAVDB 账号、弹出凭据下拉或遮挡筛选选项。
- **SEARCH-SCRIPT-WRITE-MARK-EDITED**：脚本往 `sanitizeSearchInputs` 管理的搜索框写入非空值时，必须同时设置 `dataset.userEdited = '1'`（如 `FAVUI.mount` 恢复收藏夹关键词）。否则下一批 DOM 突变就会把这个值当成误填清空。
- **SEARCH-RESULT-ECHO-KEEP**：清空误填值时必须放过「路径以 `/search` 开头且 URL 的 `q` 参数非空」的情况，`sanitizeSearchInputs` 的即时清空和 `focus` 监听两处条件保持一致。否则搜索结果页原生搜索框里回显的关键词会被清掉。
- **SEARCH-CLONE-DEDUPE-FIRST**：克隆原生搜索栏后必须先调用 `dedupeClonedIds` 给 `id` 和 `label[for]` 加后缀，再交给 `wireSearchClone` 接线，接线只用 class 选择器查找节点。否则文档里出现重复 `id`，弹窗里的 `label` 和按 `id` 查找的代码会指到隐藏的原生搜索栏，用户在弹窗里的操作落到原生节点上。
- **SEARCH-SUBMIT-PURGE-CRED**：脚本接管的搜索提交（如 `wireSearchClone` 里的 `doSearch`）在跳转前必须调用 `purgeCredentialsFromDOM`。否则设置面板或 TOP250 登录弹窗里回填的凭据在提交时仍留在 DOM，浏览器可能把这次提交当成登录并提示保存。
- **CRED-INPUT-NO-PASSWORD-TYPE**：脚本内的凭据输入框不得使用 `type="password"`，改用 `type="text"` 加内联 `-webkit-text-security: disc` 掩码，并带上 `autocomplete="off"`、`data-lpignore` 等忽略属性。否则提交搜索时 Chrome 弹出「保存密码」，已保存的 JAVDB 账号还会被回填进 WebDAV 和 Git 令牌框。（[ADR-0040](docs/adr/0040-credential-inputs-text-with-css-mask.md)）

### 年龄弹窗

- **AGEGATE-NO-TEXT-CLICK**：处理年龄确认时不得在全文档扫描 `a`、`button` 并按文本匹配调用 `.click()`。否则番号、日期或标题含 18 的影片卡片会被误点，打开详情页或新标签并反复触发。（[ADR-0016](docs/adr/0016-age-gate-cookie-instead-of-click.md)）
- **AGEGATE-NO-NAVIGATION**：`tryAgeGate` 只能移除模态层，不得点击 `/over18` 确认链接或以任何方式触发导航。否则服务端整页重定向，当前页面状态、皮肤视图和已加载的列表全部丢失。（[ADR-0016](docs/adr/0016-age-gate-cookie-instead-of-click.md)）
- **AGEGATE-MODAL-SCOPE**：只能移除 `.over18-modal` 或内部含 `a[href*="/over18"]` 的 `.modal`。范围放宽会把其他原生模态层或页面内容一起删掉。
- **AGEGATE-NO-HAS-SELECTOR**：年龄模态层的选择器不得使用 `:has()`，含确认链接的模态层用 `closest('.modal')` 上溯取得。不支持 `:has()` 的引擎会让整条选择器列表抛错，连 `.over18-modal` 也查不到，弹窗永远不会被移除。
- **AGEGATE-UNCLIP-HTML**：移除年龄模态层后必须同时从 `document.documentElement` 移除 `is-clipped`。否则弹窗消失了，页面仍然无法滚动。
- **AGEGATE-COOKIE-ROOT-PATH**：`over18=1` 必须带 `path=/` 写入。否则 Cookie 只对当前目录生效，其他路径的请求不带它，服务端在那些页面继续输出年龄模态层。（[ADR-0016](docs/adr/0016-age-gate-cookie-instead-of-click.md)）
- **AGEGATE-MO-CONSTANT-COST**：`tryAgeGate` 与 `startAgeGate` 仅在皮肤开启（`enabled`）下运行；`tryAgeGate` 保持常数开销，通过 `writeAgeGateCookieOnce`（`ageGateCookieAttempted`）每页至多写入一次 Cookie（避免 HttpOnly 不可见 Cookie 反复重写），查找模态层至多两次 `querySelector` 且不遍历节点列表。否则关闭态改动原生页，或在每次 DOM 变动里重复写 Cookie、遍历节点拖慢页面。（[ADR-0016](docs/adr/0016-age-gate-cookie-instead-of-click.md)）
- **AGEGATE-POLL-CAP**：`startAgeGate` 的首屏轮询必须保留次数上限、`enabled` 门控与 `clearDelayedSkinTimers()` 清理回收。否则不出现年龄弹窗的页面会一直执行定时器，或关闭皮肤后定时器仍触发 DOM 操作。

### 官方 App 推广条拦截

- **ADS-SKIN-GATED**：`hideJavdbAds` 在 `<html>` 没有 `emby-skin` 类时直接返回，推广条的 CSS 规则必须以 `html.emby-skin` 为前缀。否则皮肤关闭或首次安装时脚本也会改动原生页面。
- **ADS-TWO-SIGNALS**：文案启发式只在「`hasOfficialApp` 加 `hasDownloadCta`、`hasPromoDesc`、`hasAppLink` 中任一项」或「`hasAppLink` 加 `hasDownloadCta`」时命中，不得放宽成单个关键词或单个链接。否则公告、评论、标题里出现同样字样的区块会被隐藏。（设计说明：`docs/design/native-ui.md`）
- **ADS-CLIMB-BOUNDS**：候选元素的文字长度、上溯父级的文字增量必须有明确上限，上溯必须在 `body`、`main`、`header`、`.section`、`.container`、`emby-` 前缀容器和保护选择器处停下。否则上溯越过推广条边界，把列表、评论等内容区乃至整块页面骨架或皮肤开关一起隐藏。当前阈值属于启发式参数，修改须附带误伤反例与真实推广条样本，不能只凭某次漏判放宽。
- **ADS-PROTECT-BEFORE-TEXT**：候选元素和上溯中的父元素都先做 id 前缀、`PROTECT_AD_ANCESTOR_SEL`、`PROTECT_AD_DESCENDANT_SEL` 检查，通过后才读 `textContent`。否则每次扫描都要为整页网格、详情区这类大容器拼接全文，长列表页滚动时卡顿。（设计说明：`docs/design/native-ui.md`）
- **ADS-PROTECT-REGISTER**：`PROTECT_AD_ANCESTOR_SEL` 与 `PROTECT_AD_DESCENDANT_SEL` 必须由 `SKIN_CHROME_SEL` 派生（且 `SKIN_CHROME_SEL` 声明于 `hideJavdbAds` 之前以遵守 `TOPLEVEL-NO-TDZ`），新增皮肤容器或弹层时统一登记到 `SKIN_CHROME_SEL`。否则两份保护清单漂移，新容器内部带两类信号的子块会被当成推广条隐藏。（设计说明：`docs/design/native-ui.md`）
- **ADS-TOKEN-BOUNDARY-SEL**：`buildEmbyCSS` 与 `hideJavdbAds` 的类名匹配一律使用精确类或词边界属性选择器（`[class^="..."]`、`[class*=" ..."]`、`[class$="-sda"]`、`[class*="-sda "]`），不得使用无边界的 `[class*="ad-banner"]`、`[class*="moj-"]`、`[class*="sda-"]`、`[class*="-sda"]`；`:has()` 容器规则须排除皮肤及内容主容器。否则会误伤 `head-banner`、`emoji-*` 等无关原生节点。
- **ADS-HIDE-VIA-HELPER**：广告和推广条的 JS 隐藏一律经 `hideAdContainerEl`，不在别处直接加 `.emby-hide-ad` 或写内联 `display`。否则会跳过它的 id 前缀与 `PROTECT_AD_ANCESTOR_SEL` 检查，隐藏皮肤容器或 `.movie-list`、`.video-detail` 里的内容，没有 `.emby-hide-ad` 标记的隐藏在关闭皮肤时也不会被 `removeEmbyDOM` 还原。
- **ADS-THROTTLE-TRAILING**：节流留在 `hideJavdbAds` 内部，保留 250ms 尾随调用（由 `_pending` 与 `_timer` 保证只登记一个，节流期内聚合 `_pendingRoots` / `_pendingFull`，`removeEmbyDOM` 时取消定时器并清零状态）和以 `location.pathname + location.search` 为路由键清零 `_lastScan` 与 `_fullTextScanDone`；全页文本启发式扫描每路由至多执行一次并跳过受保护大子树与受节点预算约束，增量调用仅扫描传入子树。否则高频 DOM 变动反复全页扫描造成长任务，或 250ms 内插入的推广条漏检。（设计说明：`docs/design/native-ui.md`）
- **ADS-OBSERVER-ORDER**：`observeMutations` 在 `allInsideSkinChrome` 过滤之后、`hasRelevantPageMutation` 过滤之前将非皮肤 chrome 的新增元素根传给 `hideJavdbAds(addedRoots)`。否则放在前者之前，皮肤自身渲染会不断触发扫描；放在后者之后，挂在列表和详情区之外的推广条扫不到。（设计说明：`docs/design/native-ui.md`）
- **ADS-NO-REMOVE**：不得用 `remove()` 删除推广条节点。否则关闭皮肤后不刷新就无法复原原生页面。
- **ADS-SKIN-OFF-UNHIDE**：关闭皮肤时 `removeEmbyDOM` 移除 `.emby-hide-ad` 并清除对应的内联 `display`。否则 JS 隐藏的原生元素在关闭皮肤后保持隐藏，直到刷新。

### 安全 DOM 插入

- **GRID-TOP-TRYCATCH**：`restructureGrid` 中 `applyHomeRecMode` 与 `buildHomeTabs` 各自独立 `try/catch`，并位于卡片循环之前。否则顶部组件任一异常都会让主页卡片失去 3D 倾斜、高光层和悬停大图。
- **TABS-TOP-ANCHOR-LIST**：`findTopAnchor` 的候选选择器必须包含所有应位于标签栏下方的顶部元素：`h1[data-controller="recommend"]`、`#emby-rec-bar`、`#recommend-container`、`.main-tabs-wrap`、`.tabs`、`.main-tabs`、`.toolbar`。漏掉一项时可能命中更靠下的元素，标签栏被插到推荐区或分类栏下面。

### 多语言页面解析

- **I18N-SHARED-PRIMITIVES**：新增语言变体或字段别名只改 `DETAIL_FIELD_RES`、`DETAIL_ALSO_STARRED_RE`、`DETAIL_YOU_MIGHT_LIKE_RE`、`ENTITY_DIM_LABELS`（及由其派生的 `ENTITY_DIM_PREFIX_RE`）、`parseJavdbRatingText`、`detectReviewTitleStatus`、`classifyReviewActionEl`、`detectActiveReviewText`（`REVIEW_ACTIVE_WISHLIST_RE` / `REVIEW_ACTIVE_WATCHED_RE`）这些共享原语，不在消费模块里另写字面量。否则各模块口径分叉，同一页面在 hero 区有值而入库为空。（[ADR-0018](docs/adr/0018-union-regex-multilingual-parsing.md)）
- **I18N-ANCHOR-GROUP**：需要整串匹配的字段正则必须写成 `/^(?:别名|别名)$/i`。不加分组时 `^` 只约束第一个分支、`$` 只约束最后一个分支，中间分支退化为子串匹配，第一个命中即返回的块定位会把字段交给错误的行。（[ADR-0018](docs/adr/0018-union-regex-multilingual-parsing.md)）
- **I18N-ANCHOR-CLEAN-LABEL**：锚定的字段正则只能测试已去掉 `:`、`：` 和全部空白的 `<strong>` 文本，像 `detailBlockVal`、`favBlockVal`、`extractMetaLinks` 那样先清洗。否则原始标签带冒号，整串匹配全部失败。
- **I18N-NO-GLOBAL-FLAG**：共享正则不得带 `g` 或 `y` 标志。否则 `.test()` 保留 `lastIndex`，对下一个块从中间开始检测，出现间歇性漏抓。
- **I18N-ACTOR-DUAL-PROBE**：演员块保持「`<strong>` 原文匹配 `DETAIL_FIELD_RES.actors` 或块内有 `a[href^="/actors/"]`」双重探测，并且只收集 `a[href^="/actors/"]`。去掉链接探测后标签文案一变演员列表就为空，去掉链接过滤会把别的链接当成演员。
- **I18N-DUAL-PARSER-SYNC**：`extractDetailData` 与 `FAV.parseDetail` 统一复用顶层 `parseDetailCore`（`findDetailBlock` / `extractDetailLink`）提取番号、日期、时长、导演、片商、系列、评分（透传 `hasScore` / `hasCount`）、类别、演员与金标，仅在演员头像格式化（完整 URL vs `stripHost` 相对路径）及存储层附加字段上区分；修改详情页字段提取一律改共享解析器。否则页面显示和入库数据会再次分叉。
- **I18N-RELATED-SAME-RE**：`hideSection` 与 `extractSection` 必须传同一个正则常量（`DETAIL_ALSO_STARRED_RE` 或 `DETAIL_YOU_MIGHT_LIKE_RE`）。只隐藏不提取会丢掉推荐行，只提取不隐藏会出现原生和皮肤两份推荐。
- **I18N-RELATED-KEY**：`buildRow` 写入的 `data-related` 值与 `updateRelatedSections` 查询的值保持一致，不随页面语言或界面文案改动。两边不一致时，每次增量更新都会追加一行重复的推荐。
- **I18N-ASCII-WORD-BOUNDARY**：`\b` 只能紧贴 ASCII 单词分支，中日文字符前后不得紧贴 `\b`。JS 的 `\b` 只认 `[A-Za-z0-9_]`，紧贴中文时遇到标点或空格必然失配，而英文用例发现不了。
- **I18N-SIGN-IN-OUT**：英文登出、登入文本写 `sign[\s._-]?out`、`sign[\s._-]?in`，不写 `sign\.out` 这类字面点号或漏掉下划线的字符类。否则 Sign out、sign_out 等写法认不出，登出项样式和登录态判断出错。
- **REVIEW-NULL-NO-CLEAR**：`detectReviewTitleStatus`、`classifyReviewActionEl` 返回 `null` 只表示没认出，调用方不得据此清除标记。否则遇到新文案时用户的想看/看过标记会被误清。
- **I18N-REVIEW-ORDER**：`classifyReviewActionEl` 必须先判想看再判看过，看过的属性串分支保留 `!/want/` 排除。顺序颠倒后属性串含 `want_to_watch` 的按钮会被归为看过。
- **I18N-RATING-HAS-FLAGS**：判断 `parseJavdbRatingText` 及 `rating` 对象是否解析成功一律经 `ratingHasScore`、`ratingHasCount`（有布尔 `hasScore`/`hasCount` 时优先采信，旧记录缺省时回退正数判断），不用裸 `score`、`count` 真假或粗糙数字正则替代。否则没解析到的评分被当作 0 分显示、错误提取人数当作分值或污染排序。
- **ENTITY-NAME-SPLIT-ACTOR-ONLY**：实体页候选名只有演员用 `extractEntityNames` 按符号拆分；片商用 `extractMakerNames` 三形态并集，`filterByDetail` 原样采用不再拆分；导演、系列用 `extractEntityNamesWhole` 整名；番号组直接取 URL 段 `/video_codes/{前缀}`。否则「S1 NO.1 STYLE」「ケイ・エム・プロデュース」这类名字只剩碎片，「去收藏夹筛选」筛不出作品。

## 五、界面与布局

### 视觉风格与液态玻璃

调折射、光影、模糊或这类组件的销毁逻辑前，先读 [液态玻璃专项说明](docs/design/liquid-glass.md)。

- **STYLE-THREE-STACKS**：新增皮肤界面节点要同时提供三套风格的样式：经典写不带风格类的默认规则，毛玻璃写在 `html.emby-skin.emby-style-glass` 下，液态玻璃写在 `html.emby-skin.emby-style-liquid` 下。否则某套风格下会透出原生底色或文字不可读。
- **LIQUIDGLASS-CHROMIUM-FALLBACK**：`applyStyleTheme('liquid')` 必须经 `supportsLiquidGlassRefraction()` 检查内核支持（排除 Firefox、Safari 与 iOS WebKit `CriOS`/`FxiOS`）；不支持时自动回退为 `emby-style-glass`、调用 `LiquidGlass.clear()` 并给出清晰提示，不得向非 Chromium 浏览器注入内联 `backdrop-filter: url(#lg-...)`。否则非 Chromium 浏览器会因整条 `backdrop-filter` 声明失效而退化为无模糊透明壳。
- **LIQUIDGLASS-REGISTER-TARGET**：需要折射的新组件要加入 `LiquidGlass` 的 `TARGETS`，或在创建及尺寸变化后调用 `LiquidGlass.ensureApplied`（全屏 Top Layer 跨容器迁移节点如 `#efav-gallery-collect` 除外，保持 CSS 液态风格）。否则它在液态玻璃下只有样式表里的基础模糊，没有折射，或尺寸变化后位移图错位。
- **LIQUIDGLASS-NO-NESTED**：位于液态玻璃目标内部的元素不得再挂折射滤镜：`makeEntry` 与 `ensureApplied` 统一通过 `isNestedGlassTarget` 排除 `.emby-topnav` 及任意位于 `TARGETS` 祖先内部的子目标，并在样式表里把嵌套子目标的 `backdrop-filter` 置为 `none`。否则内层的 `backdrop-filter` 只能采样外层目标内部，透镜里显示的是父元素自身。（[ADR-0003](docs/adr/0003-liquid-glass-svg-displacement.md)）
- **LIQUIDGLASS-NO-CONTAIN-PAINT**：液态玻璃目标不得设置 `contain: paint` 或 `contain: strict`，`#emby-topbar` 在液态玻璃下保持 `contain: none`。否则 `backdrop-filter` 的采样被截断，透镜变成黑色或灰色实底。（[ADR-0003](docs/adr/0003-liquid-glass-svg-displacement.md)）
- **LIQUIDGLASS-CANVAS-WRITE-ONLY**：`buildMap` 的画布只用 `createImageData` / `putImageData` 写像素再 `toDataURL`，不绘制、不读回任何图片；`getImageData` 只能出现在整体包在 `try` 里的 `sampleDominantRgbFromCanvas` 中。否则跨域海报会污染画布，抛出的 `SecurityError` 中断所在调用链。（[ADR-0003](docs/adr/0003-liquid-glass-svg-displacement.md)）
- **LIQUIDGLASS-SCROLL-JITTER**：不得删除 `onScrollInvalidate` 对 `#emby-topbar` 和显示中的 `#emby-compact-bar` 的 `saturate()` 微抖动，也不得把这两条栏的内联 `backdrop-filter` 改成固定字符串。否则 Chromium 复用合成缓存，滚动时透镜里的画面停在旧帧。（[ADR-0003](docs/adr/0003-liquid-glass-svg-displacement.md)）
- **LIQUIDGLASS-AMP-CLAMP**：折射强度只经 `LiquidGlass.setAmp` 写入并钳位到 [0, 0.44]，`updateScale` 计算的 `scale` 必须保留按元素半短边的上限。否则边缘位移超出元素尺寸，采样到元素以外，图像被拉伸并露底。
- **LIQUIDGLASS-CLEAR-ON-EXIT**：离开液态玻璃时必须调用 `LiquidGlass.clear()`：`applyStyleTheme` 切到经典或毛玻璃时，以及 `removeEmbyDOM` 关闭皮肤时；宿主脱离文档时由 `pruneDisconnected` 同步清理对应 SVG 与条目。否则 SVG、观察器和内联 `backdrop-filter` 残留，内联值压过其他风格的样式，关闭皮肤后原生页面不能复原。
- **LIQUIDGLASS-REBUILD-ON-RESIZE**：`ensureApplied` 对已登记的元素只能在宽高变化时调用 `buildMap` 重建；`LiquidGlass` 仅通过 `MutationObserver` 监听 `class` 与 `childList`（不监听 `style`），元素尺寸变化统一经共享 `ResizeObserver` 按 `requestAnimationFrame` 合批复查；`applyStyleTheme` 在风格未变化且液态玻璃已就绪时不得清空重建或重弹切换遮罩。否则内联 `style` 写入会反向触发回调形成循环，或在拖动非风格设置时反复全量重绘。

### 布局引擎与原生网格恢复

- 调列数、真实尺寸测量或注册节点的销毁前，先读 [card-layout.md](docs/design/card-layout.md) 的瀑布流与刷新边界。
- **LAYOUT-REFRESH-EXPLICIT**：卡片在没有子节点增删的情况下改变高度或显隐（展开共演折叠徽章、切换筛选类、停用 `ltxFeature` 撤销角标、调整列宽），或隐藏的瀑布流容器重新显示后，必须调用 `WaterfallEngine.refresh()`。引擎只在子节点增删、图片加载、窗口缩放和字体就绪时自动重排，漏调时绝对定位的卡片会重叠、留空或停在旧宽度。（[ADR-0013](docs/adr/0013-js-masonry-absolute-positioning.md)）
- **LAYOUT-UNREGISTER-BEFORE-DESTROY**：被移除或整体替换的注册节点及其注册子树在销毁前必须先调用 `WaterfallEngine.unregisterTree(scope)`；仅复用同一注册容器而替换其中的卡片，不得据此推断旧容器已泄漏。否则真正销毁的旧节点连同观察器会留在强引用注册表里持续累积。（[ADR-0013](docs/adr/0013-js-masonry-absolute-positioning.md)）
- **LAYOUT-TEARDOWN-NATIVE-GRID**：`removeEmbyDOM` 必须执行 `WaterfallEngine.unregisterAll`、`WaterfallEngine.clearInline`、移除 `.movie-list` 上的 `emby-masonry` 与 `emby-dynamic-focus` 类，并与 `checkRouteChange` 一并调用 `InfiniteScrollManager.stop()`；关闭前已由无限滚动追加进原生列表的卡片与替换后的分页条保留至刷新或换页（[ADR-0017](docs/adr/0017-skin-opt-in-strict-activation.md) 已知例外 #72）。否则原生网格保留脚本写入的定位与高度，或关闭皮肤、换页后仍在后台继续抓取下一页。
- **LAYOUT-CLEARINLINE-NO-CLASS-FILTER**：`clearInline` 清理 `.movie-list` 及其 `.item` 时不得按 `.emby-masonry` 类筛选。`applyLayout` 先改类后清理，按类筛选会漏掉刚切走瀑布流的列表，残留的容器总高把动态聚焦网格的行撑高，卡片被拉长。
- **LAYOUT-ENSURE-BEFORE-FILTER**：`restructureGrid` 必须先调用 `ensureLayoutClasses`，再过滤面板内部列表和推荐容器。否则面板内是页面上唯一的 `.movie-list` 时会提前返回，瀑布流残留清不到。
- **LAYOUT-ENGINE-CHILDLIST-ONLY**：引擎为容器注册的 `MutationObserver` 只监听 `childList` 与 `subtree`，不开 `attributes`。引擎每趟都写卡片的 `style`，卡牌倾斜在鼠标移动时也持续写内联样式，属性观察会让整列重排连续触发。
- **LAYOUT-BATCH-READ-WRITE**：`WaterfallEngine.layout` 保持先统一写宽度、再一次读完全部 `offsetHeight`、最后批量写 `transform` 和容器高度的三趟顺序，不在同一循环里交替写宽和读高。否则 N 张卡片会触发 N 次强制同步布局，筛选和追加卡片时明显卡顿。
- **LAYOUT-BADGE-DELEGATE**：共演折叠徽章的点击由 `bindActorStackBadges` 在 `document` 捕获阶段委托处理，不写成内联 `onclick`。内联代码在页面作用域执行，访问不到闭包里的 `WaterfallEngine`，展开后不会重排；不在捕获阶段拦截，点击会先触发卡片链接跳转。（[ADR-0013](docs/adr/0013-js-masonry-absolute-positioning.md)）

### 卡牌倾斜

- **TILT-BIND-ONCE**：`attachCard3D` 绑定前检查 `box.dataset.tilt` 且确认皮肤处于开启状态（`enabled`），`attachCompactPoster3D` 检查 `poster.dataset.cpTilt`，已绑定或关闭态即返回。否则关闭态误绑原生卡片，或每次网格重建给同一张卡累加监听。
- **TILT-RAF-WRITE**：`mousemove` 回调只做计算，样式写入放进 `requestAnimationFrame`，并先 `cancelAnimationFrame` 上一帧。否则高回报率鼠标下每帧多次写样式，悬停时掉帧。
- **TILT-LEAVE-RESET**：`mouseleave` 必须取消挂起的帧并清空内联 `transform`。否则卡片停在倾斜放大态，或挂起的帧在离开后又把倾斜写回去。
- **TILT-BOX-LAYOUT-ITEM**：倾斜 `transform` 只写在 `.box`（或调用方传入的卡片元素）上，瀑布流位移和动态聚焦缩放留在 `.item`。否则倾斜覆盖 `WaterfallEngine` 的 `translate3d` 或 `is-focus` / `is-near` 缩放，卡片错位。
- **TILT-STABLE-LOCAL-COORDS**：同一悬停会话中，光标的位置与高光必须基于 `mouseenter` 缓存的稳定未变换局部几何与滚动增量，不能由上一帧倾斜后的 BCR 重新归一化；保持当前中心原点，上方对应正 rotateX、右侧对应正 rotateY。否则同一光标点会随上一帧变换得到不同角度和高光位置。
- **TILT-NOPREVIEW**：不需要悬停大图的卡片（详情页荣誉卡 `.emby-trophy-card`、`buildRow` 生成的相关影片行）调用 `attachCard3D` 时传 `{ noPreview: true }`。否则悬停会弹出封面大图，挡住详情页内容。
- **TILT-BOX-IN-ITEM**：调用 `attachCard3D` 前，`.box` 必须已经挂在它的 `.item` 下。否则 `cell` 退化为 `.box` 本身，悬停大图和快捷标记按钮拿到的不是卡片单元。
- **TILT-SHINE-CHROME**：高光层保持 `.emby-card-shine` 类名，且该类名留在 `SKIN_CHROME_SEL` 中。否则向原生 `.box` 注入高光层会被全局 MutationObserver 当成页面变化，触发多余的重构。
- **TILT-COMPACT-HITBOX**：紧凑条小封面保持 `transform-origin: left top`，命中区宽高按 `offsetWidth`、`offsetHeight` 乘以 `HOVER_SCALE` 计算，光标坐标钳位到 [0, 1]。否则放大后缓存的左上角失效，倾斜和高光偏离光标，光标在放大后的右下区域时坐标超过 1，倾斜越界翻转。
- **TILT-COMPACT-CLEANUP**：小封面的命中缓存和 `window.resize` 监听按单次悬停成对建立和解除，并在 `poster._cpCleanup` 中提供统一清理，由 `removeCompactBar` / `detachFullCoverBar` / `removeDetailDom` / `removeEmbyDOM` 释放旧 poster 的监听器。否则新实例增加而旧节点及闭包被匿名监听器长期持有。

### 动态聚焦与悬停大图

- **DF-HIDE-NOT-REMOVE**：动态聚焦只用 CSS 隐藏卡片的 `.video-title`、`.score`、`.meta`、`.efav-card-meta`、`.tags`，不删除这些节点。否则悬停大图的信息栏读不到数据，番号、标题和评分都是空的。
- **DF-LAZY-RESOLVE**：`attachDynamicFocus` 不在绑定时解析父网格或 `.item`，而在 `mouseenter` 里用 `closest` 解析并惰性调用 `ensureDynamicFocusGrid`。否则 `buildCard` 生成的收藏夹卡片只拿到 `null`，整个收藏夹网格都没有动态聚焦。
- **DF-HOVER-TRYCATCH**：悬停回调显式声明事件参数，按 `ensureDynamicFocusGrid`、`updateDynamicFocusGrid`、`dfHoverStart` 的顺序执行并各包一层 `try/catch`。否则前一步抛错会让网格委托装不上，卡片停在放大态，大图不再弹出。
- **DF-BIND-ONCE**：网格用 `data-dynamic-focus-grid`、卡片用 `data-dynamic-focus` 防止重复绑定。否则每次重新扫描都给同一元素多叠加一组监听。
- **DF-POPUP-NO-POINTER**：`#emby-df-preview` 与 `#emby-df-scrim` 保持 `pointer-events: none`。否则气泡盖住光标时卡片收到 `mouseleave`，气泡反复收起又弹出，遮罩还会拦住页面上的点击和滚轮。（设计说明：`docs/design/native-ui.md`）
- **DF-POPUP-VISIBILITY**：两个节点的隐藏态同时设置 `opacity: 0` 和 `visibility: hidden`，`visibility` 延后到淡出结束再切换。否则隐藏的气泡文字仍出现在无障碍树和页面查找结果里。
- **DF-HIDE-VIA-FN**：收起悬停大图一律调用 `dfPopupHide`，不直接移除 `.show`。否则延迟计时和短视频预览不会停止，卡片的原生 `title` 也不会还原。
- **DF-SWITCHTAB-CLEAR**：`switchTab` 在切换视图前调用 `dfPopupHide(true)`。否则切到收藏夹、手气不错、画廊或 TOP250 之后，DOM 里还留着上一部影片的标题和元数据。
- **DF-ITEM-BEFORE-GATE**：`dfHoverStart` 在检查 `dfPreviewOn()` 之前写入 `dfPopup.item`。否则关闭悬停大图后全局巡检不再跟踪当前卡片，一旦丢失 `mouseleave`，动态聚焦的缩放收不回来。
- **DF-PATROL-KEEP**：`dfBindMouse` 注册的全局 `mousemove` 巡检与 `ensureDfPreview` 注册的捕获阶段 `scroll` 收起由 `dfPopup.mouseBound`、`dfPopup.scrollBound` 防止开启期间重复绑定；关闭皮肤时必须经 `removeEmbyDOM` 调用 `dfUnbindGlobalListeners()` 统一解绑并在重新开启时按需重绑。缺少它们则网格重建后缩放卡住、滚动后气泡错位，漏解绑则在关闭态残留监听或反复累积。（设计说明：`docs/design/native-ui.md`）
- **DF-POPUP-REUSE-SRC**：气泡图片取卡片已加载的 `currentSrc || src`，只有开启无水印封面时才经 `JavdbAppCoverService.upgradePopupImg` 升级。否则每次悬停都请求一张大图，光标快速扫过网格时对图床发出大量请求。
- **DF-CHROME-CLEANUP**：`#emby-df-preview`、`#emby-df-scrim`、`#emby-detail-video-pop` 保留在 `SKIN_CHROME_SEL` 和 `removeEmbyDOM` 的清理列表中。否则气泡和弹窗的内容变化会触发全局 MutationObserver 重构，关闭皮肤后节点和播放残留。
- **FAV-RIBBON-LIST-ONLY**：`FavCardBadgeManager`（`.emby-fav-ribbon`、`.emby-in-list` 与悬停大图 `.dfp-inlist`）仅标记 `listIds.length > 0` 的已入清单作品，严格跳过 `#emby-favorites-panel`，并通过单次读库构建的 O(1) 内存索引渲染（不得逐卡调用 `dbGetMovie`）；SVG 书签渐变 `id` 须单调唯一（`buildRibbonSvg`），底部横向极光渐变与左侧 3px 竖条经 `.emby-in-list` 直接画在卡片容器上且不覆写标题 `:visited` 字色，停用或卸载时须同时清除 `.emby-fav-ribbon` 与 `.emby-in-list`。否则想看/看过作品会被误标为已入清单、卸载旧卡造成渐变失效、大库下产生大量事务拖慢主线程，或关闭后残留渐变背景。

### 封面模式

- **COVER-MODE-VIA-APPLYSETTINGS**：封面模式只经 `applySettings` 切换，新增的模式专属监听、`<html>` 类名或内联变量要在对应的 `detachFusionScroll` / `detachFullCoverBar` 与 `removeEmbyDOM` 里清理。否则旧模式的滚动监听继续改写 `<html>` 类名，模式之间样式串扰，关闭皮肤后监听仍在空转。
- **COVER-BUILD-REEVAL**：`buildDetailRoot` 结尾必须按当前模式调用 `arrangeHero`，并在融合模式先经 `resetFusionMetrics` 清空缓存与折叠态再补一次 `fusionOnScroll`、全封面模式补一次 `ensureCompactBar` 与 `compactBarOnScroll`。否则 `applySettings` 运行时 hero 还不存在，首次进入混合模式时按钮留在中栏，首屏的折叠或紧凑条状态也不会被评估。
- **FUSION-NO-MEASURE-COLLAPSED**：根节点带 `cover-fusion-collapsed` 时不得测量或写入 `fusionCachedTitleTop` / `fusionCachedShift`，`measureFusionMetrics` 在折叠态返回 `null`，封面 `load` 与窗口 `resize` 回调也先判断折叠态。否则缓存的标题位置可能小于 80，展开边界变成 0 或负数，滚回顶部也恢复不了大图。
- **FUSION-CACHE-PER-DETAIL**：新详情页的 hero 接管页面或离开详情页时，先经 `resetFusionMetrics` 清除旧页几何缓存及 collapsed/shift 状态，再从新的展开态建立缓存，不能只复用融合滚动监听。否则两页上方内容高度不同时，新页沿用上页的折叠点。
- **FUSION-TOP-GUARD**：`fusionOnScroll` 里 `y <= 30` 时无条件移除 `cover-fusion-collapsed` 与 `--fusion-shift` 的守卫必须先于阈值判断，且不依赖缓存。否则缓存一旦失真，页面顶部留下大片空白，大图再也回不来。
- **FUSION-TITLETOP-FLOOR**：`measureFusionMetrics` 算出的 `titleTop` 必须保留 `Math.max(450, …)` 下限。否则异常测量值会让展开边界 `titleTop − 80` 落到顶部守卫范围以下，重现大图丢失。
- **FUSION-HYSTERESIS**：融合折叠边界 `titleTop − 10` 与展开边界 `titleTop − 80` 之间必须保留间隔。否则布局切换本身就会在临界位置反复触发折叠与展开，画面闪烁。
- **FUSION-SHIFT-PAIRED**：添加 `cover-fusion-collapsed` 时同时写入 `--fusion-shift`，移除时一并移除。否则内容在折叠瞬间上跳，或展开态留下多余的上边距。
- **FUSION-NO-MEASURE-ON-SCROLL**：融合模式的滚动回调里不得测量几何，测量只在缓存为空、封面 `load`、窗口 `resize` 时进行。否则每帧 `getBoundingClientRect` 在液态玻璃风格下造成强制回流和卡顿。
- **FUSION-NO-ASYNC-HEIGHT**：融合模式下不得异步改变 hero 上方或标题上方区域的高度；新增节点要预留固定高度，或在非折叠态插入后重新测量。否则缓存不会自动失效，折叠点偏离标题。
- **COMPACT-BAR-CHROME**：`#emby-compact-bar` 必须留在 `SKIN_CHROME_SEL` 中，并由 `removeCompactBar`（经 `removeDetailDom` / `detachFullCoverBar` / `removeEmbyDOM`）移除。否则紧凑条重建会触发全局 MutationObserver 的详情页重构，关闭皮肤后还会残留固定条。
- **COMPACT-BAR-REBUILD-GATE**：`ensureCompactBar` 无参调用且页面上没有 `#emby-detail-hero` 时移除残留紧凑条并返回，并且只在番号与 `bar.dataset.code` 不同时重建内容（重建前先清理旧小封面监听）。否则列表页会残留旧紧凑条；`compactBarOnScroll` 每帧都调用它，不比较番号就会每帧重写紧凑条并重新绑定小封面。
- **COMPACT-BAR-DETAIL-OWNERSHIP**：紧凑条的可见性必须归属于当前详情页；离开详情页或无当前 hero 时，`ensureCompactBar`、`compactBarOnScroll` 与 `removeDetailDom` 统一经 `removeCompactBar` 移除已有条并清理小封面监听，后续滚动也不会让它重新出现。

### 筛选浮窗

- **FILTER-DRAFT-COMMIT**：维度选项的勾选、评分滑块以及多值维度严格交集（演员共演/类别严格/金标同入）和头像/尺寸/常浏览排序/隐藏男优/金标/备注等开关均写入弹窗草稿局部变量，只在「确定」里写回数据域。否则取消后主列表或状态开关已经被改，用户回不到打开前的状态。
- **FILTER-NOTED-ENTITY-SCOPE**：「只看有备注」下，演员、导演、片商、系列的维度选项只统计有实际备注的实体自身在当前候选集中的作品数。否则同片其他演员或实体会借一部有备注的作品进入选项，候选条件与备注实体筛选的真实含义不符。
- **NOTE-VCODE-NAMESPACE**：番号系列（`/video_codes/{PREFIX}`）备注统一使用 `vcode:` 前缀并对前缀做大写归一化，不得复用单部作品备注的 `code:` 前缀。否则番号系列备注会误进入作品备注集合与孤儿清洗豁免判定，也会污染「仅显示备注作品」筛选。
- **FILTER-DOMAIN-CONSISTENT**：`cur`、草稿来源和提交目标必须按 `galleryMode` 从同一个数据域取（收藏夹 `state` / `state.filters`，画廊 `galleryFilter`，TOP250 `Top250ViewManager.getFilter` / `setFilter`）。串用会让收藏夹、画廊、TOP250 的筛选互相覆盖。
- **FILTER-MODE-EXPLICIT-ARG**：调用 `openFilterModal` 必须显式传 `false`、`true` 或 `'top250'`，不能把函数引用直接交给 `addEventListener`。否则事件对象让三种模式判定全为假，草稿从 `galleryFilter` 拷贝却提交到 `state.filters`。
- **FILTER-OPTIONAL-CB-GUARD**：仅部分模式创建的开关元素（`freqCb`、`onlyAwardCb`、`incompleteCb`、`notesCb`、`wantedCb`、`watchedCb`、`customMetaCb`）读写前必须判空。否则在其他模式下 `openFilterModal` 中途抛错，筛选弹窗不出现。
- **FILTER-GENDER-CATCH**：`FAV.dbAllActorGenders()` 的失败必须就地捕获，只让「隐藏男优」降级。否则 await 抛错，筛选弹窗不出现。
- **FILTER-VIDS-INIT**：`vids` 必须在 `modalVids` 定义之后、首次 `computeDimOpts` 与 `draw` 之前初始化，并在 `refreshModalDims` 里同步。否则开启演员头像时 `draw` 读到未初始化的 `vids` 抛错，演员维度整体消失。
- **FILTER-RECOMPUTE-DIMS**：改变候选集的操作（只看有备注、只看未补全、想看、看過、只看金标、仅纠错记录 `#efav-custom-meta-only`、演员共演/类别严格/金标同入切换胶囊及严格模式下点选选项）之后，必须经 `refreshDimVidSource` 对全部维度重算 `opts` 并调用 `allDraws` 重绘；`modalVids()` 与 `applyAndRender()` 共享 `matchesCustomMetaScope` 与 `isHiddenByLists`（显式勾选清单白名单时优先放行、无清单记录不受屏蔽清单影响、仅当所属清单全部被屏蔽时才隐藏，且不影响统计中心），收藏夹默认只展示真实收藏（至少属于一个清单或有想看/看过标记），开启 `customMetaOnly` 时展示全部带有效 `customMeta` 的作品（兼顾已收藏纠错与无清单无标记受保护记录，若指定清单范围则取交集）；所有维度均创建区块并按当前可渲染列表动态切换显隐，候选收窄后不在 `opts` 中的已选值以 `0` 计数项保留供点击取消。否则打开时为空的维度放宽条件后不出现，或隐藏的已选项无法取消却继续生效。
- **FILTER-HIDEMALE-PRUNE**：仅在「隐藏男优」变为勾选开启时从 `tmp.actors` 剔除已选男优，并同步刷新演员维度角标（共演模式下同时重算全部维度）；取消勾选时不得误删已选男优。否则勾选后角标不同步，或取消勾选反把已选男优清掉。
- **FILTER-ACTOR-NORM**：收藏夹（`applyAndRender`、`strictIntersectVids`）、画廊（`matchGalleryFilter`）与 TOP250 比较演员时两侧都经 `normActorName` 并经 `ActorLinkManager.matchMovieActors`（传入含 `href` / `slug` 的演员对象与由 `buildActorNameSlugMap` 构建的名称到 `slug` 索引）同时按 `slug` 与归一化名称做等价类匹配；同一关联组内的多个马甲在共演/严格模式下经 `expandActorEquivalenceClasses` 折叠为单个等价类（任一马甲命中即满足该等价类）。否则带「(無碼)」等后缀的同一演员、译名不一致或按 URL/ID 直连的马甲会被漏匹配，共演交集也会把同组马甲误收窄消失或筛出 0 部作品。

### 每周推荐与手气不错

- **REC-MAIN-LIST-FILTER**：选取主新片网格的代码（布局类、瀑布流注册、标签栏锚点、无限滚动的 `findMainMovieList`、`ensureFavSurface` 的挂载锚点）必须用 `isRecommendList` 和 `isPanelInternalList` 排除推荐容器与面板网格，解析远端页面（`loadNext` 的下一页、`LuckyViewManager.loadData` 的 `/lucky`）取卡片时也要跳过推荐容器。否则无限滚动把下一页追加进推荐横栏，推荐卡混进主列表或抽卡结果，瀑布流对横栏做绝对定位。
- **REC-NO-LAYOUT-CLASS**：`#recommend-container` 不得带 `emby-masonry` / `emby-dynamic-focus`，也不注册进 `WaterfallEngine`，`enhanceCardItem` 不给 `isRecommend` 卡片挂 `attachDynamicFocus`。否则单行横栏被瀑布流定位或按宫格缩放，布局错乱。
- **REC-VISIBILITY-CLASSES**：推荐容器的显隐只能由 `emby-rec-rail`、`emby-rec-collapsed`、`emby-rec-hidden` 及含 `#recommend-container` 的规则控制。依赖原生内联 `display:none` 时，全局网格规则会让推荐栏强制展开、占满首屏。（设计说明：`docs/design/native-ui.md`）
- **REC-FAV-VIEW-SUPPRESS**：推荐横栏的展开规则在桌面与 `max-width:700px` 断点两处都带 `html.emby-skin:not(.emby-fav-view)`，`emby-fav-view` 的隐藏列表保留 `#recommend-container.emby-rec-rail` 与完整展开选择器的同特异性压制。否则展开态直接切进全屏面板时 `display:flex !important` 胜出，推荐封面从透明面板背后透出。
- **REC-COLLAPSE-GLOBAL**：折叠偏好只存 `SET_KEYS.homeRecCollapsed`，`data-cookie-key` 只用于 NEW 角标与 `REC_SEEN_COOKIE_KEY`。按 cookie-key 记折叠会让用户收起的横栏每期自动展开。（设计说明：`docs/design/native-ui.md`）
- **REC-SKIN-OFF-RESTORE**：给推荐卡补的 `.box` 必须标记 `data-emby-added-box="1"` 且 `removeEmbyDOM` 只移除带标记的，接管前把原生内联 `display` 存入 `embyOrigDisplay` 并在关闭皮肤时写回，重置 `.movie-list` 内联 `display` 时跳过推荐容器。否则关闭皮肤后原生推荐卡残留皮肤样式、原生 `.box` 被误删，或用户收起的推荐区被重新展开。（设计说明：`docs/design/native-ui.md`）
- **FAV-VIEW-HIDE-NATIVE**：`html.emby-skin.emby-fav-view` 下必须隐藏 `nav.navbar`、`nav.sub-header`、`.site-announce`、`.main-tabs-wrap`、`h1[data-controller="recommend"]`、`#emby-rec-bar`、`#recommend-container`、LTX 横轨、原生 `.movie-list`、分页、`.has-text-centered.my-5`，以及详情页结构（`#emby-detail-root`、`#emby-detail-bg`、`#emby-detail-scrim`、`#emby-compact-bar`、`.video-detail`）和底部/浮动节点（`#footer`、`.float-buttons`、`#jhs-infinite-loader`）；四个全屏面板自身均保持不透明底色（`var(--e-bg, #14161c)` / `#1a1a1a`）承载 `.efav-bg`。否则毛玻璃和液态玻璃风格下或从详情页等任意页面切入手气不错时，底层页面内容会穿透到面板底部。（[ADR-0042](docs/adr/0042-fav-view-hides-native-layers.md)）
- **FAV-VIEW-HIDE-SCOPE**：`.emby-fav-view` 下不得隐藏 `main` 或 `.container`，新增隐藏选择器必须为 `#emby-lucky-panel`、`#emby-favorites-panel`、`#emby-top250-panel` 内的同名结构保留带 ID 的例外或 `:not(... *)` 排除。否则面板内容被一起隐藏成空白，或用户困在空白页无法回到主页。（[ADR-0042](docs/adr/0042-fav-view-hides-native-layers.md)）
- **LUCKY-NO-INFINITE**：`InfiniteScrollManager.init` 在 `isLuckyPage()` 为真或页面有 `a[data-controller="lucky-shuffle"]` 时移除 `#jhs-infinite-loader` 并返回。否则无分页的页面被当作末页，底部出现「已经到底了」。
- **LUCKY-CACHE-BUST**：抽卡请求的 URL 必须带每次不同的 `_t` 参数。否则网络层的 GET 备忘与在途合并返回上一批，「换一批」看起来没有反应。
- **LUCKY-FETCH-SEQ**：`LuckyViewManager.loadData` 每次请求递增 `fetchSeq`，回包时序号已变或面板已断开就丢弃。否则连续点「换一批」时，先发出的慢请求会覆盖后来的结果。
- **LUCKY-LIST-ONLY**：抽卡只请求 `/lucky` 列表页，只在首次进入标签、点击「换一批」或「重试一次」时发起，不预取抽到影片的详情页。否则后台访问 `/v/{slug}`，污染账号。

## 六、预览、媒体与外部站点

### 演员头像与实体悬浮卡

- **AVATAR-NO-GENDER-FILTER**：`fetchIndex` 必须把 `Filetree.json` 里 `Content` 下的全部目录（包括 `9-Javrave`）压进索引，头像匹配不按性别或目录过滤。否则男演员失去高清头像，还要引入从 JAVDB 页面判断性别这种经常缺数据的逻辑。
- **AVATAR-INDEX-IDB-CACHE**：`Filetree.json` 只在 IndexedDB `meta` 仓库里的索引缺失或超过 `TTL_MS` 时下载解析，平时从 `META_KEY`（`gfriends_actor_index_v5`，含 `folders`、`map`、`squareMap`、`multiMap`）恢复成内存 `Map`，且该可重建索引不随备份导出。否则每次加载页面都要下载并解析约 6.5 MB 的 JSON，卡住主线程、浪费流量并膨胀备份体积。
- **AVATAR-URL-ENCODE-PARTS**：`buildUrl` 必须对目录名和文件名分别 `encodeURIComponent` 并保留文件名后的查询串，不能对整条地址用 `encodeURI`。否则文件名里的 `#`、`?`、`&` 不被转义，CDN 返回 404。
- **AVATAR-LOOKUP-SYNC-LOCAL**：`getAvatarUrl` 和 `ActressService.getAliases` 必须保持同步、只读内存和本地存储，不得为单个演员发网络请求；索引未就绪时只能调用由 `loadPromise` 合并的 `ensureLoaded`。它们在每次渲染头像和判断收藏时都会被调用，一旦按演员发请求，列表渲染就会形成请求风暴。
- **AVATAR-IMG-DATA-ATTRS**：脚本生成的演员头像 `<img>` 必须带 `data-gfriends-actress`（演员名）和 `data-official-avatar`（官方头像地址），圆形/1:1 方框头像还须携带 `data-avatar-shape="circle"`，不写内联 `onerror`。缺前者时 `refreshAllAvatarsUI` 刷新不到这张图；缺 `data-official-avatar` 时 Gfriends 地址失败会直接隐藏；缺 `data-avatar-shape` 时刷新会丢失 1:1 方图双槽选图；内联 `onerror` 在严格 CSP 下被拦截。
- **AVATAR-GF-FAILED-STICKY**：`refreshAllAvatarsUI` 不得对带 `data-gf-failed` 的图片重新使用 Gfriends 地址，也不得对带 `data-official-failed`（或同地址已自然宽为 0）的图片重新显示官方头像；`handleImgFallback` 在 `data-official-failed` 已置位时不再回退至已失效官方地址。否则每次刷新或切换开关都会反复请求或露出破图并盖住首字徽章。
- **WIKI-ACTION-API-ORIGIN**：维基百科查询的主路径必须是 MediaWiki Action API（`/w/api.php`）并带 `origin=*`，抓取条目 HTML 只能作为 API 失败后的退路。否则 `GM_xmlhttpRequest` 不可用、请求退回原生 `fetch` 时被 CORS 拦截，资料卡整体失效。（[ADR-0004](docs/adr/0004-actress-profiles-via-wikipedia-api.md)）
- **ACTRESS-MISS-TTL**：`_miss` 负缓存的有效期不得超过 10 分钟，并且必须带 `_v4Safe` 标记。时间太长会让一次失败锁住演员资料；不带标记的记录会被 `getLocalCache` 立即删除，悬停时反复请求。
- **ACTRESS-INFO-GATE**：调用 `ActressService.getActressData` 前必须检查 `isPluginEnabled('actressInfo')`。`getActressData` 自身不检查开关，漏查时用户关掉「女优信息与收藏标记」后仍会向维基百科发请求。
- **ACTRESS-PREFETCH-SERIAL**：详情页与「我的关注」面板可视区预取演员资料均须单worker逐个 `await` `getActressData`（关注面板相邻请求间隔 1200ms 且随关闭弹层递增会话代次中止），不得并发发起。每位演员最多要经过日文直查、中文桥接、中文与日文搜索多次请求，并发预取会在页面打开时向维基百科集中发出大量请求，容易被限流。
- **ACTOR-TIP-SYNC-RENDER**：`showNoteTip` 必须先同步渲染 `#emby-note-tip`（名字、状态、收藏按钮、备注区和「资料获取中…」），再异步补资料；`getActressData` 的回调写入前必须核对 `noteTipEl._actorTarget === target.el` 且卡片仍有 `show` 类。否则等待网络期间悬停没有反应、鼠标一动卡片就关闭，或者把上一位演员的资料写进当前卡片。
- **ALIAS-SAME-PERSON-ONLY**：只有确认属于同一人物的维基词条才能经 `recordAliasGroup` 写入别名组；无论是日文还是中文 `opensearch` 搜索候选，均须先经 `_searchWikiTitles` 与 `_isWikiTitleCandidateMatch`（去除消歧义括号并折叠简繁与异体字后比对基础词条名）再通过 `_isActressWikiBody` 正文关键词校验，才采纳结果或写入别名组。别名组同时用于 `getAvatarUrl` 和 `FavoriteActressManager.isFavorite`，分错组会把别人的头像和收藏红心显示到这位演员身上。
- **AVATAR-CSS-URL-SAFE**：将头像 URL 写入 `.ava` / `.efav-actor-ava-wrap` 等元素内联 `backgroundImage` 前必须经 `formatCssBgUrl` 校验网络或相对路径协议并转义 `\`、引号、括号与空白。否则含特殊字符或伪协议的地址会破坏 CSS 上下文或引发样式注入。
- **AVATAR-FAIL-COOLDOWN**：Gfriends 索引拉取失败时必须把 15 分钟冷却时间戳写入持久存储（`jhs_gfriends_last_fail_at`），冷却期内跳过 CDN 请求；CDN 不可用但 IndexedDB 仍有已过期的非空索引 `staleMap` 时降级使用 `staleMap`。否则每次刷新都会重复下载大体积索引，且网络波动时全站高清头像退化。
- **WIKI-MISS-VS-ERROR**：维基查询 `_fetchWikiDoc` / `_fetchJson` / `tryJaPage` / `tryZhPage` 必须分离明确缺失（`missingtitle`、`invalidtitle`、HTTP 404、`#noarticletext`，返回 `null`）与网络/限流/服务端错误（HTTP 429/5xx、超时、异常响应，向上抛错）；`getActressData` 仅在零请求错误时写入 `_miss`，发生错误时保留已过期的非空正面缓存。否则临时限流或断网会被写成 10 分钟 `_miss` 并抹掉原有生平缓存。

### 图床、相对路径、无水印封面与图片降级

- **COVER-STRIP-HOST**：写入 `coverThumb`、`coverLarge`、`actors[].avatar`、`customMeta.actors.added[].avatar` 与画廊记录前必须经 `FAV.stripHost`，且 `FAV.stripHost` 对 `blob:`、`data:`、`javascript:` 等非 `http(s)` 地址返回空串。否则完整地址在图床换域名后仍指向旧域名，非网络协议地址入库后永久破图或引入风险。（[ADR-0023](docs/adr/0023-relative-image-paths.md)）
- **COVER-JDB-HOST-ONLY**：`coverThumb`、`coverLarge`、`actors[].avatar` 与 `customMeta.actors.added[].avatar` 只存 JAVDB 图床相对路径，第三方图片地址不得写进这组字段；`importJSON` 在计算 `fieldRichness` 前先经 `normalizeMovieImgPaths` / `normalizeGalleryImgPaths` 剥离路径。否则 `FAV.ensureImgHost` 会把第三方完整地址剥成路径，渲染时拼到 jdbstatic 上变成 404。（[ADR-0023](docs/adr/0023-relative-image-paths.md)）
- **IMG-HOST-DETECTED-ONLY**：`FAV.ensureImgHost` 只能在 `imgHostDetected` 为真时改库（同步治愈遗留的完整地址、`/rhe951l4q` 或 `/small_covers/` 记录且只在确有改动时提示）并写入 `lastImgHost`。否则会以未经验证的默认域名为准剥离地址并记下 `lastImgHost`，记录被拼到可能不可用的域名上。（[ADR-0023](docs/adr/0023-relative-image-paths.md)）
- **IMG-PATH-REWRITES-KEEP**：`FAV.stripHost`、`FAV.resolveImg`、`Top250ViewManager.updateImgServer` 与顶层纯函数 `normalizeFallbackImgUrl`（遵循 TOPLEVEL-NO-TDZ，不引用 `FAV`）必须保持同一契约：`/small_covers/` 改 `/thumbs/`、去掉 `/rhe951l4q` 前缀或映射为可用图床域名、旧镜像域名改当前图床域名。否则移动端接口、旧备份与 `data-official-avatar` 回退路径会返回 403 或破图。
- **APP-COVER-ORIG-READ**：从页面 DOM 读封面地址去入库、建索引或探测图床时，必须先读 `data-javdb-app-cover-orig` 再回退 `src`，复制封面节点时一并复制该属性。否则无水印模式下拿到的是 `blob:`，入库后为空或无效，画廊收藏会存下空封面。
- **APP-COVER-ORIG-ONCE**：`data-javdb-app-cover-orig` 只记录非 `blob:` 原图地址且首次替换写入后不被 `blob:` 覆盖；`buildDetailRoot`、`ensureCompactBar`、`syncDetailHeroMirrors` 与 `upgradePopupImg` 严禁把 `blob:` 写入原图属性，悬停切换卡片时 `dfPopupShow` / `dfPopupHide` 须重置 `dfExpectedCover`、`javdbAppCover`、`javdbAppCoverPending` 与 `imgFbTries` 并刷新 `javdbAppCoverOrig`。否则备份值退化为已回收的 `blob:`，紧凑条或悬停大图切换后保留上一张卡片的旧图或破图。
- **APP-COVER-RESTORE**：无水印替换按 `JavdbAppCoverService.isActive()` 激活（`javdbAppCover` 开启且满足 `enabled` 为真或非首次安装 `STORAGE_KEY`/`javdb_plugin_javdbAppCover` 已写盘）；`removeEmbyDOM` 仅在 `isActive()` 为假时调用 `stop()`，为真时改调 `sync()` 保持原生封面替换。`JavdbAppCoverService.stop()`（`restoreAll`）必须按 `detailOrig` / `javdbAppCoverOrig` 还原全部卡片、详情背景、`#emby-compact-bar .ecb-poster img` 与 `#emby-df-preview img`，随后再对缓存的全部 blob 调用 `URL.revokeObjectURL` 并复位 `pauseDepth = 0`、`paused = false`、`failMap` 与 `dirtySet`；`storeBlobUrl` 扫描在用地址时须包含 `#emby-detail-bg` 的背景图 `blob:` URL。否则停用插件后页面、紧凑条或悬停大图残留失效 `blob:`、详情虚化背景在滑出阈值时丢失图片，或重开后封面替换被残留暂停计数卡住。
- **APP-COVER-VERIFY**：解码结果必须通过 `isCompleteImage` 才能生成 blob，带防缓存参数重拉后仍不通过就保留网页端原图。否则 CDN 截断的封面以半截灰块显示，并在整个会话内被 `blobCache` 复用。
- **APP-COVER-SKIP-BLOB**：`toAppCoverUrl` 不得识别 `blob:`、`data:` 地址。否则服务观察器会把自己写入的 `blob:` 当作新封面再次替换，属性写入反复触发观察器。
- **APP-COVER-PAUSE-PAIRED**：每次调用 `JavdbAppCoverService.pause()`，对应的关闭路径上都要调用一次 `resume()`。否则引用计数不归零，替换队列停止出队，本次会话之后的封面一直显示带水印原图。

### 剧照嗅探

- **PREVIEW-CLICK-ONLY**：`PreviewSys.fetch` 与 `PreviewSys.fetchFromSite` 只在用户点击嗅探按钮或弹窗里的来源按钮时调用，不加悬停预取或后台批量嗅探。否则 `local` 源会在用户不知情时访问 JAVDB 搜索页和 `/v/{slug}`，并向第三方站点发出成批请求。（[ADR-0022](docs/adr/0022-preview-sniff-on-click-only.md)）
- **PREVIEW-SEQUENTIAL-SOURCES**：`PreviewSys.fetch` 按 `getPreviewSiteConfigs` 的顺序逐个尝试已启用的源，拿到图片就返回，不并发请求全部源。否则用户拖拽设定的优先级失效，每次点击都同时打到所有第三方站点，更容易触发 429/403 风控。
- **PREVIEW-MATCH-OR-NULL**：内置解析器（`_fetchJavfree`、`_fetchJavstore`、`_fetchBlogjav`、`_fetchProjectjav`）、`_fetchLocal` 远端搜索分支与自定义模板解析 `_fetchCustom` 必须按目标番号校验候选条目或页面标题，找不到匹配项时返回 `null`，不得盲目回退到搜索结果第一条或抓取搜索页整页任意图片；`_fetchLocal` 读取 `.preview-images .tile-item` 时须通过 `collectJavdbPreviewGallery` 显式排除 `.preview-video-container` 与非图片/登录链接，`_fetchCustom` 收集到的相对图片路径须以实际请求页 URL 为基准传入 `toAbsUrl`。否则第三方模糊搜索或无剧照页会把别的作品封面、原生预告入口或失效相对地址当成当前番号剧照写入 7 天缓存。
- **PREVIEW-CODE-NORM**：全部解析器比对番号时必须经 `matchPreviewCode` / `buildPreviewCodeRegex` 使用边界正则校验（容忍字母与数字间空白、连字符与下划线，支持 `FC2-1234567` 与 `FC2-PPV-1234567` 互认，并禁止前接字母数字、后接数字或无边界子串命中）；`_fetchLocal` 当前页直读对比 `currentPageCode()` 时须忽略大小写。否则 `ABP-100` 会误拿 `ABP-1001`、小写番号无法命中当前页直读捷径。
- **PREVIEW-CACHE-SUCCESS-ONLY**：只有 `status === 'success'` 的结果能经 `_saveDbCache` 写入 IndexedDB 的 `jhs_prev_` 持久缓存，`_getDbCache` 也只返回 `success` 且未超过 `TTL_MS` 的记录；`no-data` 仅允许以 `NO_DATA_TTL_MS`（60 秒）短期保存在 L1 内存 `PreviewSys.cache` 中，且只有在未发生超时或请求异常（含 HTTP 404/410 与确认无结果）时写入，修改配置或站点模板时通过 `clearNegativeCache` / `clearSiteCache` 清理。否则一次网络波动或风控会让该番号长期无法再嗅探，而无短效 L1 负缓存又会在连续点击无图番号时反复冲击第三方站点。
- **PREVIEW-PENDING-FINALLY**：`PreviewSys.pending` 的在途条目在 `finally` 中删除，删除前先确认条目仍是本次的 Promise。否则同一番号之后的点击一直拿到上一次的结果，失败后本会话内无法重试。
- **PREVIEW-TIMEOUT-ABORT**：`fetch` 与 `fetchFromSite` 的总时限（`netTimeoutRace`）及单站点预算（`computePreviewSiteBudget` 按剩余总时限和剩余启用品数量动态切分并钳位单步请求 `timeout`）到期时均须调用对应 `AbortController.abort()`，并移除外层信号转发监听、将 `signal` 传入每个 `gmHttp.request`。否则慢源耗尽总时限使后续站点毫无机会尝试，且已超时的 GM 请求仍在后台继续占用配额。
- **PREVIEW-URL-PARAM-DELETE**：去掉图片地址里的尺寸参数时，只用 `URLSearchParams.delete` 删除 `width`、`height`，URL 解析失败时的正则兜底也只删这两个参数。否则整段查询串被删掉，依赖 `v=` 等签名参数的 CDN 返回 403。
- **PREVIEW-SITES-MERGE**：新增内置源只能在 `getPreviewSiteConfigs` 里按 id 差集插入 `local` 之前，不得清空或覆盖 `javdb_preview_sites`。否则用户的排序、启停和自定义源会丢失。
- **PREVIEW-BUILTIN-TEMPLATE-CONTRACT**：四个内置第三方解析器通过 `buildPreviewSearchUrl` 读取用户配置的含 `{code}` 的 `http(s)` 网址模板（留空或无效时回退默认模板），设置列表 `renderFullPreviewSiteList` 对其开放镜像域名修改（保留 `{code}` 与留空恢复默认），并将仅服务当前站点的 `local` 模板框锁定为只读；否则内置源改域名无法配置或修改模板被静默忽略。
- **PREVIEW-MODAL-CLEANUP-SEQ**：`ModalView` 统一追踪 `mouseMoveHandler`、`mouseUpHandler`、`keyHandler` 与 `_sessionSeq`，关闭路径（点击遮罩/关闭键、`Esc`、`syncQuickStatusPreviewUI`、`removeEmbyDOM`、`checkRouteChange`）统一调用 `ModalView.close()` 幂等注销全部 `window` 监听并移除节点，且 `#jdbe-preview-modal` 须登记在 `SKIN_CHROME_SEL` 中；弹窗内点击切换预览源或「重新嗅探」（`.pm-btn-refresh`）时须比对递增的切换代数与会话代数，过时或已关闭弹窗的回包直接丢弃。否则直接删除 DOM 会永久泄漏全局监听，慢源迟到回包也会覆盖新选择的来源与画廊。
- **PREVIEW-FORCE-INVALIDATE**：`PreviewSys.fetch(code, true)` 与 `PreviewSys.fetchFromSite(siteId, code, true)` 强制重新嗅探前必须递增对应键的请求代次并经 `AbortController` 中止旧在途请求、再经 `invalidateCache` 同时删除 L1 内存与 L2 IndexedDB 的 `jhs_prev_` 旧缓存（即使本次重新嗅探返回无图也不保留旧缓存），写回 L1/L2 缓存前核对请求代次仍为最新；指定站点强制刷新成功时同步更新番号主缓存键。否则 7 天持久化旧缓存会在重新嗅探无图或下次打开时继续回弹误匹配剧照，或旧在途请求反覆盖新刷新结果。
- **PREVIEW-CUSTOM-ID-PREFIX**：新建的自定义源 id 用 `custom_preview_` 加时间戳，删除按钮只给 id 以 `custom_` 开头的源。否则用了内置 id 的自定义源会被 `_fetchBySiteConfig` 分派到内置解析器、模板被忽略，被删掉的内置源也会在下次 `getPreviewSiteConfigs` 合并时重新插回 `local` 之前。

### 短视频预览

- **DFV-SINGLE-ENTRY**：悬停大图和 `DetailVideoPreview` 取短视频只调用 `getPreviewVideoBlobUrl`，不直接调用 `fetchPreviewBlob` 或自己拼 CDN 地址。否则会绕过 `dfVideoCache`、在途请求合流和番号归一化，同一番号重复下载，负缓存也不起作用。
- **DFV-INFLIGHT-DEDUP**：`getPreviewVideoBlobUrl` 必须在 `dfVideoInFlight` 上按小写归一化番号合并并发在途 Promise，写回 `dfVideoCache` 成功 Blob 前与失败写入负缓存前都先复查当前是否已存在有效 Blob 条目，绝不覆盖已有 Blob 或重复调用 `URL.createObjectURL`。否则加载未完成时移开再回悬停会触发重复整段下载、覆盖泄漏旧 Blob URL，甚至用后续失败覆写成功条目。
- **DFV-TRANSIENT-NO-PERM-MISS**：`fetch123AvBlob` 与 `fetchMissAvBlob` 均优先通过匿名 `GM_xmlhttpRequest` 拉取（避免缺省 CORS 响应头把 404/403 掩盖成页面 `fetch` 的不透明网络错误，回退 `fetch` 时带 `credentials: 'omit'`），并与 `fetchPreviewBlob` 共同区分明确无源（HTTP 404/410 或响应小于 1000 字节，`definite`）、403 类暂拒（`soft`，写 60 秒 `DF_VIDEO_SOFT_MISS_TTL` 短期负缓存）以及超时/网络错误/429/5xx（`transient`，超时时同时中止底层 `fetch` 或 GM 请求句柄），仅 `definite` 可写入持久会话 `false`，`transient` 不得写入负缓存，交由用户下次主动悬停再试而非自动后台循环重试。否则缺少 CORS 头的 404 会导致无片段卡片反复请求，而偶发网络超时又会把有片段的作品在本会话内锁死。
- **DFV-CODE-LOWERCASE**：番号在拼 CDN 地址、算 `coreMd5` 前缀、作 `dfVideoCache` 键之前一律 `trim().toLowerCase()`。否则详情页 DOM 里的大写番号会算出错误的哈希前缀，123AV 返回 404，大小写不同的缓存键也互不命中。
- **DFV-MISSAV-REFERER**：`fetchMissAvBlob` 请求 `d.surrit.com` 并经 `GM_xmlhttpRequest` 发出且附带 `Referer: https://missav.ws/`，不改成页面 `fetch`。否则无 CORS 响应头会导致页面请求失败且无法识别真实 HTTP 状态码。（[ADR-0028](docs/adr/0028-short-preview-fetch-as-blob.md)）
- **DFV-MIN-SIZE**：`fetch123AvBlob` 与 `fetchMissAvBlob` 把小于 1000 字节的响应当作失败。否则状态码 200 的空文件或错误页会被当成片段写进缓存，这个番号在当前页面里一直播不出来，也不会再请求。
- **DFV-DEFAULT-OFF**：`dfVideoPreviewOn` 只在 `SET_KEYS.dfVideoPreview` 的值为 `'1'` 时开启，缺省保持关闭。否则用户每次悬停都会在不知情时向两个第三方 CDN 下载视频。
- **DFV-DETAIL-USER-TRIGGERED**：`DetailVideoPreview` 只在用户悬停或点击 `.emby-preview-video-btn` 时取流，不在详情页加载时预取。否则每打开一部详情页都会在用户不知情时向两个第三方 CDN 下载视频，而这个按钮本来就不受缺省关闭的 `dfVideoPreview` 开关约束。
- **DFV-SWITCH-LINK**：快捷设置浮层、设置中心「外观与显示」、插件管理三处保持同样的联动：打开视频开关时如果 `dfPreviewOn()` 为假，就用 `setPluginEnabled` 和 `SET_KEYS.dfPreview` 一并打开悬停大图；关闭悬停大图时把 `SET_KEYS.dfVideoPreview` 写回 `'0'` 并调用 `stopDfVideoPreview`。否则视频开关显示为开启，却没有大图气泡，视频永远不会播放。
- **DFV-DELAY-SYNC**：`dfVideoDelayMs`、`#full-dfvideodelay` 滑块、`input` 回调与 `syncSettingsControls` 的回填必须使用同一份延迟配置。缺省值和可调范围属于产品参数，调整时同步这几处即可，不在播放路径另写独立常量。否则界面显示的延迟与实际触发时机不同。
- **DFV-TOKEN-CHECK**：悬停气泡的每个异步步骤（计时器、取流返回、`canplay` / `loadeddata` / `playing` 事件、`play()` 的 Promise）恢复后都检查 `dfPopup.hidden` 与 `dfVideoToken`，`DetailVideoPreview.show` 在取流返回后检查 `currentToken`。否则上一张卡片迟到的视频会在下一张卡片的气泡里播放，上一次打开的取流结果也会写进新弹窗。
- **DFV-AUTOPLAY-MUTED**：由悬停触发的 `play()`（`tryPlayDirectSource` 与 `DetailVideoPreview.show`）调用前先设 `muted`、`defaultMuted` 和 `volume = 0`。否则没有用户手势时浏览器按自动播放策略拒绝播放，视频不出现。
- **DFV-REVOKE-TRIM-ONLY**：`dfVideoCache` 里的 Blob URL 只由 `trimVideoCache` 回收（以快照 `Array.from(dfVideoCache.entries())` 遍历到不超过上限，遇到 `#emby-df-preview .dfp-video` / `#emby-detail-video-pop .edv-video` 正在使用的 URL 时跳过且不陷入死循环），调用方不自行 `revokeObjectURL`；`fetchPreviewBlob` 在首个源胜出后立即中止落败源 `AbortController`。否则其他调用方之后命中缓存会拿到失效地址黑屏、队头正在播放时 `while` 死循环，或落败请求继续白白消耗流量。（[ADR-0028](docs/adr/0028-short-preview-fetch-as-blob.md)）
- **DFV-TRIM-AFTER-WRITE**：任何写入 `dfVideoCache` 的路径（包括写入负缓存 `false` 或 `soft-miss`）写完都调用 `trimVideoCache`。否则条目会随浏览时长无上限地累积在内存里。（[ADR-0028](docs/adr/0028-short-preview-fetch-as-blob.md)）
- **DFV-VIDEO-OVERLAY**：`.dfp-video` 保持绝对定位叠在 `.dfp-media-wrap` 里的 `img` 上，由 `img` 决定气泡尺寸。否则视频就绪时气泡尺寸跳变，`dfPopupSize` 与 `dfPopupReposition` 按图片比例算出的位置失效。

### 高清预告片与 javspyl

- **TRAILER-ON-INTERACTION**：线路解析只由 `.emby-preview-trailer-btn` 的悬停（`HdTrailerService.prefetch`）或点击（`HdTrailerService.open`）触发，不在打开详情页时自动进行。否则每看一部影片都向 DMM 并发近十个请求，容易被限频。
- **TRAILER-LAZY-OFFICIAL-ON-OPEN**：解析 JAVDB 新版懒加载原生预告接口（`#preview-video-box video[data-url="/v/{slug}/preview_url"]`）只能由用户主动打开弹窗（`allowLazyOfficial: true`）且 `isJavdbUserLoggedIn()` 为真时触发，不得在 `prefetch()` 或详情页加载时请求；端点必须经 `validateLazyOfficialEndpoint` 限定为同源 `/v/{slug}/preview_url`，响应必须经 `parseLazyOfficialResponse` 校验 JSON `Content-Type` 与 `http(s)` 媒体地址（拒绝未登录返回的 `text/javascript`）。否则会违反后台不访问 `/v/{slug}` 红线或向非预期地址携带站内凭据。
- **TRAILER-DMM-MATCH**：`searchDmmContentIds` 的检索结果必须经 `dmmContentIdMatches` 比对后才使用，不用子串匹配。否则短番号会命中包含它的其他编号，播放错误的作品。
- **TRAILER-DMM-LEAD-DIGITS**：`dmmContentIdMatches` 保持把开头数字前缀视为同一厂商（`1star00531` 匹配 `STAR-531`），同时要求数字去前导零后相等。否则带数字前缀的商品永远匹配不上，有预告也显示不出。
- **TRAILER-NO-SHORT-CLIP**：不把悬停短视频（`getPreviewVideoBlobUrl` / `dfVideoCache`）加入预告片线路。否则用户期待完整预告，得到的是十几秒的片段。（[ADR-0045](docs/adr/0045-javspyl-embed-public-page.md)）
- **TRAILER-EMBED-LAST**：javspyl 线路的 `scoreOf` 保持最低，`onReceiveSources` 在解析未结束时不自动选中它，`pickPreferredIdx` 只在没有可用直连线路时才落到它。否则能下载、能画中画的直连线路被嵌入页抢先，第三方页面被不必要地加载。（[ADR-0045](docs/adr/0045-javspyl-embed-public-page.md)）
- **TRAILER-EMBED-SANDBOX**：`#jhsTrEmbed` 保留 `sandbox` 且不加 `allow-top-navigation`，并保留 `referrerpolicy="no-referrer"`。否则第三方页面能把 JAVDB 整页跳走，或得知用户正在看的详情页地址。（[ADR-0045](docs/adr/0045-javspyl-embed-public-page.md)）
- **TRAILER-EMBED-CONTROLS**：嵌入线路下保持下载按钮禁用、画中画按钮隐藏，`onKeyDown` 除 Esc 外不处理按键；底栏提示跨域 iframe 获焦会拦截 `Esc`（引导点击右上角 `×` 或弹窗外遮罩），窗口 `blur`/`focus` 监听高亮 `#jhsTrClose` 并在 `closeModal` 中解绑。否则下载拿到的是 HTML 页面、快捷键操作已隐藏的 `video`，或用户误以为弹窗卡死。（[ADR-0045](docs/adr/0045-javspyl-embed-public-page.md)）
- **TRAILER-EMBED-DIAG-BANNER**：所有直连线路失败或无可用直连而自动切入 `javspyl` 时，必须在 `#jhsTrDiagBar`（三套视觉风格适配且可关闭）展示基于按番号隔离的 `TrailerDiag` / `getDiagInfo` 失败原因（含频率限制、受限地区、网络异常等），并在切回视频模式时立即隐藏；若直连线路仍存活而用户手动点选 `javspyl`，保持横幅隐藏。否则用户切到嵌入页后看不到直连失效与切换网络出口的诊断提示。
- **TRAILER-PROBE-RANGE**：`probeUrl` 对 MP4 保持 `Range: bytes=0-0`（收到 200/206 响应头立即 `abort()`），对 `.m3u8` 等待 `onload` 校验 `#EXTM3U`（`onreadystatechange` 仅对 `>= 400` 快败）；`runBackgroundProbes` 用会话级 `probedUrls` 去重而不在批间递增 `probeToken`，并以实时 URL 查找写回 `sources` 状态；`loadHlsClass` 在任意非成功或 `null` 分支重置 `hlsLibPromise`。否则每次打开弹窗都在后台完整下载多条预告，或在未读清单前误断探活、覆盖旧对象导致探活圆点永久停在转圈。
- **TRAILER-DMM-REFERER-SCOPE**：`Referer: https://www.dmm.co.jp/` 只加在 URL 属于 `dmm.com` / `dmm.co.jp` 的请求上，`GMHlsLoader`、`downloadRouteMedia`、`probeUrl` 都按同一判断，且三者对非同源地址一律保持 `anonymous: true`。否则其他源站收到伪造来源或站内 Cookie。（[ADR-0037](docs/adr/0037-trailer-hls-via-gm-loader.md)）
- **TRAILER-HLS-DOWNLOAD-DECRYPT**：`downloadRouteMedia` 下载 HLS 必须经 `parseHlsMediaPlaylist` 处理 `#EXT-X-MEDIA-SEQUENCE`、`#EXT-X-MAP`（前置合并初始化分片并输出 `.mp4`）、`#EXT-X-BYTERANGE` 与 `#EXT-X-KEY`：标准 `METHOD=AES-128` 使用浏览器原生 Web Crypto `AES-CBC` 解密，遇到 `SAMPLE-AES` 等不支持的加密方式直接中止并报错，不输出损坏文件。否则加密或 fMP4 分片合并出的文件完全无法播放。
- **TRAILER-CACHE-VERIFIED**：`resolveCache` 按 `official`、`direct`、`dmm` 分来源记录缓存桶与过期时间；对于适用 DMM 的番号（`isDmmEligibleCode`），只有 DMM 本次确有已验证线路（`!unverified`）时才写入 `dmm` 桶，读取缓存时也仅当 `dmm` 桶有效才视为完整命中。否则 JAVDB 原生预告或厂商直链的成功会掩盖 DMM 临时失败，让同一作品十分钟内不再重试 DMM。
- **TRAILER-DMM-OPTIONAL-CRED**：`searchDmmContentIds` 默认使用随脚本保留的公开客户端凭据常量（`DEFAULT_DMM_API_ID`、`DEFAULT_DMM_AFFILIATE_ID`）；仅当用户在设置中心「外部网站」填入成对非空的 `javdb_dmm_api_id` 与 `javdb_dmm_affiliate_id`（经 `secretGet` 读取）时优先使用用户配置，只填单侧时回退默认值。否则单侧覆盖会导致 DMM API 鉴权失配或使无配置用户无法检索 DMM 预告片。
- **HLS-CDN-PINNED**：`HLS_CDN_URL` 保持固定版本号，不改为 `latest` 或版本范围。否则新版本改变接口会让 HLS 线路失效，并在用户不知情时执行未经审查的代码。（[ADR-0044](docs/adr/0044-hlsjs-runtime-from-jsdelivr.md)）
- **TRAILER-ROUTE-FAIL-CAP**：`handleRouteFailure` 对带 `alt` 的线路只换备用域名重试一次，累计失败次数超过线路数加一时停止自动换线；HLS `MEDIA_ERROR` 恢复上限 2 次后转入 `handleRouteFailure`；`downloadRouteMedia` 4-worker 分片池遇首个错误立即中止同组兄弟分片请求。否则失效线路之间会循环重试或无限恢复解码器、持续空跑剩余分片下载。
- **TRAILER-STALE-GUARD**：异步回调（hls.js 加载、清单解析、探活结果）恢复执行时先检查 `closed`、`attachSeq`、`probeToken`。否则迟到的结果会改动已关闭或已换线的播放器。
- **TRAILER-CLOSE-VIA-CLOSEMODAL**：`open()` 仅在 `activeSession` 就绪后调用 `JavdbAppCoverService.pause()`；播放中 `timeupdate` 触发 `savePlaybackPos(false)` 经 1500ms 节流，关闭弹窗一律经 `closeModal`（模块外经 `HdTrailerService.close`）并执行 `savePlaybackPos(true)`。否则未建好会话即停封面队列无法恢复、高频写 `sessionStorage`，或 hls.js 和 iframe 在后台继续拉流出声、按键与焦点监听残留。
- **TRAILER-CHROME-CLEANUP**：`#emby-hd-trailer-modal` 保留在 `SKIN_CHROME_SEL` 与 `removeEmbyDOM` 的清理列表中。否则弹窗内的变化会触发观察器重构，关闭皮肤后弹窗残留。

### 磁力验车

- **MAGNET-VERIFY-ON-CLICK**：只在用户点击「在线验证」时由 `WhatslinkVerifier.query` 查询这一行的磁力，不在页面加载、悬停或后台预取。否则整页磁力会被发往第三方，并可能触发对方限流。（[ADR-0033](docs/adr/0033-whatslink-query-on-click.md)）
- **MAGNET-VERIFY-ANON**：`WhatslinkVerifier.query` 的请求保持只读 `GET` 与 `anonymous: true`（`fetch` 回退保持 `credentials: 'omit'`）。否则请求会携带并保存 whatslink.info 的 Cookie，第三方能把用户的多次查询关联起来。
- **MAGNET-ERROR-READABLE**：`WhatslinkVerifier.query` 在 `GM_xmlhttpRequest.onerror` 与 `fetch` 回退失败分支必须包装并返回可读的 `Error` 实例，不得直接 reject 原始响应对象；`injectMagnetVerifyButtons` 提示失败时仅提取字符串消息。否则网络异常或被拦截时页面弹出 `Whatslink 验车失败: [object Object]`。
- **MAGNET-SHOT-NOREFERRER**：Whatslink 弹窗的大图 `.jhs-whatslink-hero` 和每张缩略图都在 HTML 模板里直接写 `referrerpolicy="no-referrer"`，不依赖 `ensureImageNoReferrer` 事后补属性。否则缩略图在挂入文档前就开始加载，第一次请求带着 JAVDB 的 Referer，截图可能被图床防盗链拒绝。
- **MAGNET-BTN-DEDUP**：`injectMagnetVerifyButtons` 处理每一行前先检查行内是否已有 `.jhs-verify-btn`，有就跳过。否则按钮插入触发的详情页增量重建会再次插按钮，观察器自触发循环。
- **MAGNET-BTN-BULMA**：`injectMagnetVerifyButtons` 仅在皮肤开启且插件 `magnetVerify`（默认开启）启用时注入「在线验证」按钮并仍沿用 JAVDB 原生 Bulma 类 `button is-info is-small is-outlined`；关闭皮肤（`removeEmbyDOM`）或关闭 `magnetVerify` 插件（`setPluginEnabled`）时清理 `.jhs-verify-btn` 并调用 `WhatslinkVerifier.close()` 关闭弹窗。否则关闭态或停用插件后仍侵入原生磁力行，或弹窗及按键监听残留。
- **MAGNET-NATIVE-UNTOUCHED**：按钮只插在原生下载链接之后或按钮容器末尾，不改动「複製」「下載」的节点和事件。否则脚本异常或第三方故障会连带破坏原生的复制与下载。
- **MAGNET-VERIFY-LOADING-GUARD**：请求进行中按钮保持 `is-loading`，点击处理函数遇到 `is-loading` 直接返回。否则连点会对同一磁力重复发请求、反复重建弹窗。
- **MAGNET-MODAL-KEY-UNBIND**：关闭 Whatslink 弹窗时解绑 `document` 上的 `keydown` 监听，监听器发现 `.jhs-whatslink-overlay` 已不在文档中时也自行解绑。否则每打开一次就多留一个全局监听，换页后仍在响应方向键和 `Esc`。

### 预览画廊收藏

- **GALLERY-ID-FROM-SRC**：画廊收藏 id 只由 `vid` 和灯箱当前大图的 `src` 经 `FAV.stripHost` 组成，不用番号拼图片路径。否则因 JAVDB 图片目录是分片值，拼出的地址打不开，id 也对不上真实图片。（[ADR-0036](docs/adr/0036-gallery-id-vid-and-stripped-src.md)）
- **GALLERY-PATH-STRIP**：画廊记录的 `previewUrl`、`coverUrl` 只存去掉域名的路径，封面经 `curCoverRel` 先读 `data-javdb-app-cover-orig` 再读 `src`。否则无水印封面的会话级 `blob:` 地址写进库，下次打开画廊时封面加载失败。（[ADR-0036](docs/adr/0036-gallery-id-vid-and-stripped-src.md)）
- **GALLERY-NONIMAGE-EMPTY**：`fancySrc` 遇到非图片帧必须返回空串：实例分支检查 `slide.type` 和地址扩展名，DOM 分支在存在激活滑块时只在该滑块内找图。否则停在预告片帧时会把相邻剧照写进画廊。（设计说明：`docs/design/media-sources.md`）
- **GALLERY-DISCOVERY-SOURCES**：灯箱发现保留全部触发来源（`fbObserver`、`window.__embySyncGalleryCollect`、`[data-fancybox]` 点击补查、`fullscreenchange`、`pageshow`），`syncGalleryObserver` 每次自己查询 DOM，并在 `document.body` 被替换时重新挂按钮和 `observe`。否则 `body` 被替换、bfcache 恢复或灯箱延迟创建时按钮不出现。（设计说明：`docs/design/media-sources.md`）
- **GALLERY-KEEP-OBSERVER**：皮肤开启期间 `fbObserver` 不在 `beforeunload` 断开、按钮也不在此时移除，`pagehide` 只调用 `stopPoll`；`initGalleryCollect` 仅在皮肤启用时挂载，关闭皮肤时由 `removeEmbyDOM` 调用 `FAVUI.teardownGalleryCollect()` 停止轮询、断开 `fbObserver` 并移除 `#efav-gallery-collect`。否则点击 `magnet:` 或从 bfcache 返回后按钮不再出现，或关闭态仍保留观察器并出现在原生灯箱上。
- **GALLERY-POLL-GATED**：只在皮肤开启、位于详情页、灯箱打开三项同时满足时轮询，`poll` 发现任一项不满足立即 `stopPoll`，皮肤关闭时并经 `FAVUI.teardownGalleryCollect()` 立即回收按钮与监听。否则定时器在后台空转，皮肤关闭后按钮还会出现在原生灯箱上。轮询周期按响应性与持续 DOM 读取成本评估，不能为追求更快而取消启停条件。（设计说明：`docs/design/media-sources.md`）
- **GALLERY-STATE-SYNC-SET**：按钮的收藏状态只由 `FAV.isCollected` 同步决定，文字与 `saved` 类只由 `paintSaved` 设置；写库只走 `FAV.dbPutGallery` / `FAV.dbDeleteGallery` 的包装。否则快速翻图时异步查询的结果会显示到别的图上，绕过包装写库会让 `collectedSet` 与库不一致。
- **GALLERY-FULLSCREEN-HOST**：`document.fullscreenElement` 包含灯箱容器时，`ensureBtnMounted` 把按钮移进全屏元素，退出全屏后挂回 `body`。否则全屏元素进入 Top Layer，按钮无论 `z-index` 多大都看不到。
- **GALLERY-STATE-TRISTATE**：`collectedSet` 维护三态 `galleryState`（`'loading'` / `'ready'` / `'error'`）与 `ensureGalleryReady(forceRetry)`；详情页和画廊灯箱在按钮点击处维护忙锁，非 `'ready'` 时先等待加载或重试（对应 `.is-loading` / `.is-error` 态）且不写库，结束后按当前停驻的图片 ID 重绘；`dbPutGallery` 写入前调用 `dbGetGallery(id)` 复核，避免覆盖已有同键记录。否则索引尚未加载或加载失败时点击会静默丢写入，快速切图后写入错位或覆盖原有画廊条目。
