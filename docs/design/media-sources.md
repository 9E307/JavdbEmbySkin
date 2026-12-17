# 媒体来源：当前状态机与失败模型

本文只还原短视频预览、高清预告片与预览画廊的现有跨模块状态及失败表现。决策边界见 [ADR-0028](../adr/0028-short-preview-fetch-as-blob.md)、[ADR-0037](../adr/0037-trailer-hls-via-gm-loader.md)、[ADR-0044](../adr/0044-hlsjs-runtime-from-jsdelivr.md) 与 [ADR-0045](../adr/0045-javspyl-embed-public-page.md)。

## 短视频预览：并发竞速、在途合流与分层负缓存

- `fetchPreviewBlob` 同时启动 123AV 与 MissAV（`d.surrit.com`）；首个合格 Blob 即胜出，并在 `onBlob` 内立即调用落败源 `AbortController.abort()`（取消底层 `GM_xmlhttpRequest` 或回退 `fetch`），避免无效流量继续下载。
- 123AV 与 MissAV（`d.surrit.com`）均优先经匿名 `GM_xmlhttpRequest`（`anonymous: true`）以 `arraybuffer` 取回后重包为 `video/mp4`（仅在无 `GM_xmlhttpRequest` 时回退 `credentials: 'omit'` 的页面 `fetch`），借此规避两路响应缺失 `Access-Control-Allow-Origin` 导致的 CORS 拦截并保留真实 HTTP 状态码，MissAV 一路额外附带 `Referer: https://missav.ws/`。两路各自携带 10000ms 超时与底层中止（`AbortController` / GM `abort()`），并把小于 1000 字节的响应视为 `miss`；字节内容最终只经 `getPreviewVideoBlobUrl` 变成 Blob URL（`trimVideoCache` 按条数上限淘汰时基于快照遍历并跳过在播 `<video>` URL，避免死循环或误吊销正在播放的片段）。
- 卡片有两道独立带宽闸门：`dfPreviewDelayMs` 到时且光标仍在封面才打开悬停大图，`dfVideoDelayMs` 再等待后才取流；当前缺省分别为 0.8 秒与 0.6 秒。任一阶段移开都不会启动新的双源下载，但不取消已经启动的请求。
- 悬停视频默认关闭，需悬停大图与 `dfVideoPreviewOn` 同时开启；详情页视频按钮不受这个默认开关约束，但只在用户悬停或点击后取流，不在详情页加载时预取。
- `dfVideoInFlight` 按小写番号合流并发在途 Promise，避免同一番号加载未完成时移开再回悬停发起重复竞速与 Blob URL 泄漏；写入成功 Blob 或负缓存前均先检查是否已有 `blob` 条目。`dfVideoCache` 只在本页内存保存小写番号到 `{ type: 'blob'|'direct', url }`、`{ type: 'soft-miss', expires }` 或 `false` 的映射；成功与失败共用 FIFO 上限，`trimVideoCache` 用 `while` 淘汰最早插入项并统一回收 Blob URL。
- 失败按双源结果分类：两路均为 404/410 或空响应（`miss`）才写持久会话 `false`；403 类暂拒写 60 秒 `DF_VIDEO_SOFT_MISS_TTL` 软负缓存；任一路出现超时、网络错误、429 或 5xx 均属于瞬时失败（`transient`），不写负缓存，由下次手动悬停再试而不做自动循环重试。
- `stopDfVideoPreview` 清除待启动计时器、递增 `dfVideoToken` 并停止旧 `<video>`；`DetailVideoPreview.hide` 同样使旧 token 失效，`removeEmbyDOM` 与 `checkRouteChange`（离开详情页时）则调用 `DetailVideoPreview.destroy` 停止播放、解绑窗口 `scroll` / `keydown` 监听并移除 `#emby-detail-video-pop`。网络方面，123AV 与 `d.surrit.com` 走 `GM_xmlhttpRequest` 时其同键二进制请求可在调度层做在途合并，但不进五分钟 memo。

规则与验证：[DFV-SINGLE-ENTRY](../../CODING_STANDARDS.md#短视频预览)、[DFV-INFLIGHT-DEDUP](../../CODING_STANDARDS.md#短视频预览)、[DFV-TRANSIENT-NO-PERM-MISS](../../CODING_STANDARDS.md#短视频预览)、[DFV-DEFAULT-OFF](../../CODING_STANDARDS.md#短视频预览)、[DFV-TOKEN-CHECK](../../CODING_STANDARDS.md#短视频预览)、[DFV-REVOKE-TRIM-ONLY](../../CODING_STANDARDS.md#短视频预览)、[DFV-TRIM-AFTER-WRITE](../../CODING_STANDARDS.md#短视频预览)；浏览器 checks「[短视频预览](../agents/browser-checks.md#短视频预览)」。

## 高清预告片：渐进解析、分源缓存与诊断横幅

- 解析路线依次发布 JAVDB 原生预告（已挂载的直链，或在用户主动打开播放器且处于登录态时，按需以同源 `GET` 校验并解析 `#preview-video-box video[data-url="/v/{slug}/preview_url"]` 返回的 JSON 地址；预取与未登录态不触发该请求）、厂商 CDN 直链、按番号构造的猜测 DMM 线路，再从 DMM `html5_player` 的 bitrates 增添已解析线路；`resolve` 的 `inFlightMap` 合并同番号解析任务（并保留最近快照供迟到监听回放），渐进通知所有订阅者。javspyl 只由播放器附在列表末尾，不属于直连解析结果。
- `unverified` 标识猜测地址；DMM 从 bitrates 取得的地址清除此标记。界面所谓“已验证”实际是 `!unverified && !embed`，JAVDB 原生与厂商直链也计入，因此它不等于后台探活或实际播放已经成功。
- 后台探测把结果另存为 `_probe`：`true`、`false` 只改变线路圆点，`false` 还会把非当前的 `unverified` 线路标为 `_dead`；结果为 `null` 时恢复未决，不能据此判死。探测成功不会把猜测地址升级为已验证地址。

三组标记不能互换：`unverified` 来自解析方式，`_probe` 记录一次后台探测，`_dead` 是本弹窗用于线路样式与自动选线排除的失效标记。可用的已验证地址仍可能播放失败，探测失败的非猜测线路也不会仅因 `_probe === false` 被排除。

- 播放失败先尝试一次 `alt` 备用域名，再标记当前 `_dead` 并增加本会话级 `failCount`，自动寻找下一条未失效线路；累计次数超过当前线路数加一后停止自动切换。手动选择会清除所选线路的 `_dead`、重置 `failCount` 并保存线路标签，之后打开时优先找同名直连线路。
- 新线路渐进到达时保留当前 URL 与运行期状态；尚未开始播放且当前是猜测或 embed 时，出现存活的已验证直连可触发升级。开始播放后不因更高分线路迟到而自动换线。用户始终可显式选择 embed。
- embed 的 `scoreOf` 最低，解析未结束时不会自动选中；只有没有可用的存活直连、或直连逐条失败后才自动落到 javspyl。此时隐藏 `<video>`、禁用下载和画中画，iframe 保持 sandbox；因跨域 iframe 获焦后浏览器会拦截父文档 `Esc`，底栏显式提示点击右上角 `×` 或弹窗外遮罩关闭，窗口 `blur` 检测到焦点进入 `#jhsTrEmbed` 时高亮 `#jhsTrClose` 并在关闭时解绑监听。`TrailerDiag` 按归一化番号分别记录（`byKey`，上限 40 个）并在 `#jhsTrDiagBar` 展示来自 `getDiagInfo` 的原因横幅（覆盖频率限制、受限地区、网络异常及无收录提示，适配三套视觉风格并支持关闭；切回直连视频时自动收起，有存活直连且手动选择 `javspyl` 时不显示）。DMM 解析失败不会改变原生或厂商线路的来源标记，其他来源成功也不会把 DMM 猜测改写成已验证。
- `resolveCache` 按 `{ official, direct, dmm }` 分来源存储十分钟缓存桶；对于适用 DMM 的番号（`isDmmEligibleCode`），只有当 `dmm` 桶存在未过期且含 `!unverified` 的线路时才允许整体命中返回，否则仍触发 DMM 重新解析并保留/刷新原生或厂商来源。命中 `inFlightMap` 后也不会用原生预告的成功掩盖 DMM 的临时失败。
- DMM ItemList 检索（`searchDmmContentIds`）默认回退随脚本保留的公开客户端凭据常量（`DEFAULT_DMM_API_ID` / `DEFAULT_DMM_AFFILIATE_ID`）；用户在设置中心「外部网站」填入成对非空个人凭据（`javdb_dmm_api_id`、`javdb_dmm_affiliate_id`，存于 GM 沙箱且默认不随备份导出）时优先采用用户配置，只填单侧时退回默认值。
- HLS 播放经按需加载的固定版本 hls.js 与 `GMHlsLoader`；原生 MP4 直接交给 `<video>`。`probeUrl`、`GMHlsLoader` 与 `downloadRouteMedia` 均经 `isDmmMediaUrl` 按域名设置 DMM 的 `Referer`，并仅对同源地址携带凭据（外站一律 `anonymous: true`）；`<video>` 节点不再写入无效的 `referrerpolicy`/`referrerPolicy`，仅 `#jhsTrEmbed` 保留 `referrerpolicy="no-referrer"`。
- HLS 下载（`downloadRouteMedia` + `parseHlsMediaPlaylist`）解析 `#EXT-X-MEDIA-SEQUENCE`、`#EXT-X-MAP`（含可选 `BYTERANGE`，下载初始化分片并前置合并为 `.mp4`）、`#EXT-X-BYTERANGE` 与 `#EXT-X-KEY`：支持标准 `METHOD=AES-128`（经浏览器原生 Web Crypto `AES-CBC` 使用显式 `IV` 或 128 位大端序号 IV 解密，按密钥 URI 缓存导入后的 `CryptoKey`），遇到 `SAMPLE-AES` 或非 `identity` 等不支持的加密方式时立即中止并给出可读中文错误，不保存损坏文件。

规则与验证：[TRAILER-LAZY-OFFICIAL-ON-OPEN](../../CODING_STANDARDS.md#高清预告片与-javspyl)、[TRAILER-HLS-DOWNLOAD-DECRYPT](../../CODING_STANDARDS.md#高清预告片与-javspyl)、[TRAILER-EMBED-LAST](../../CODING_STANDARDS.md#高清预告片与-javspyl)、[TRAILER-EMBED-CONTROLS](../../CODING_STANDARDS.md#高清预告片与-javspyl)、[TRAILER-EMBED-DIAG-BANNER](../../CODING_STANDARDS.md#高清预告片与-javspyl)、[TRAILER-CACHE-VERIFIED](../../CODING_STANDARDS.md#高清预告片与-javspyl)、[TRAILER-ROUTE-FAIL-CAP](../../CODING_STANDARDS.md#高清预告片与-javspyl)、[TRAILER-STALE-GUARD](../../CODING_STANDARDS.md#高清预告片与-javspyl)、[TRAILER-DMM-REFERER-SCOPE](../../CODING_STANDARDS.md#高清预告片与-javspyl)、[TRAILER-DMM-OPTIONAL-CRED](../../CODING_STANDARDS.md#高清预告片与-javspyl)；浏览器 checks「[高清预告片与 javspyl](../agents/browser-checks.md#高清预告片与-javspyl)」。

## 预览画廊：发现一次，打开期间持续同步

`fbObserver` 仅在皮肤开启（`applySkin(true)` 调用 `initGalleryCollect`）时注册并只观察 `body` 的直接子节点；关闭皮肤时 `removeEmbyDOM` 调用 `FAVUI.teardownGalleryCollect()` 停止轮询、断开 `fbObserver`、解除监听并移除 `#efav-gallery-collect`。开启态下一旦灯箱存在，`poll` 每 350ms 运行，直到灯箱消失、离开详情页、皮肤关闭或 `pagehide`。每趟 `fancySrc` 都先读 Fancybox 实例 API，再经激活滑块、可见面积等 DOM 回退取得当前图片；非图片帧返回空串并隐藏收藏按钮。

实例“存在”不代表当前图片与按钮收藏状态已同步：翻图时实例可一直可用，而 `fbObserver` 又看不到灯箱内部切换。因此不能在实例不可用时才轮询，也不能把实例 API 当一次性初始化。每趟重读当前图，才能由 `FAV.isCollected` 重算按钮状态并阻止当前帧沿用上一帧的 `saved`。

画廊内存索引 `collectedSet` 维护三态生命周期 `galleryState`（`'loading'` / `'ready'` / `'error'`，经 `FAV.getGalleryState()` 与 `FAV.ensureGalleryReady(forceRetry)` 读取和触发重试）。详情页灯箱 `initGalleryCollect` 与画廊面板灯箱在按钮点击处维护并发忙锁：状态未就绪时触发加载或重试（`.is-loading` / `.is-error`）且不写入库，就绪后才执行收藏/取消并按当前实际停驻的图片 ID 重绘按钮；`dbPutGallery` 写入前通过 `dbGetGallery(id)` 检查避免覆盖既有同键记录。

这组细化行为属于设计说明，不再另立独立 ADR：实例挂载方式和激活选择器会随 Fancybox 实现变化，替换 `fancySrc` 或 `poll` 的适配实现不改变预览画廊的 `vid|相对路径` 身份，也不需要收藏库迁移。

规则与验证：[GALLERY-KEEP-OBSERVER](../../CODING_STANDARDS.md#预览画廊收藏)、[GALLERY-POLL-GATED](../../CODING_STANDARDS.md#预览画廊收藏)、[GALLERY-NONIMAGE-EMPTY](../../CODING_STANDARDS.md#预览画廊收藏)、[GALLERY-STATE-SYNC-SET](../../CODING_STANDARDS.md#预览画廊收藏)、[GALLERY-STATE-TRISTATE](../../CODING_STANDARDS.md#预览画廊收藏)；浏览器 checks「[预览画廊收藏](../agents/browser-checks.md#预览画廊收藏)」。

## 播放站可用性探测：严格番号匹配与空页过滤

- 外部播放站片源检测仅发只读 `GET`（经 `sendProbe` 与 `runCheckQueue` 有界队列，`sendProbe` 显式携带 `anonymous: true` 并支持 `AbortSignal` 与 `gmHttp.request` Promise 回退；会话可用性缓存 `siteAvailabilityCache` 经 `memCacheSetCapped` 限制最多 2000 条），结果只驱动菜单项 `.emby-site-status` 徽标（✓ / ✕），不修改跳转 URL；换页、关闭皮肤或重建下拉菜单时通过 `abortPlaySiteProbes()` 中止在途探测，且取消探测不写入负面缓存。
- 对 Jable 探测返回的页面由 `evaluateJableHtml(html, strictRe, finalUrl)` 先剥离 `<script>`/`<style>`/`<noscript>`，防止内联脚本埋点文案误触发空页判定，随后显式拒绝含 404 或「找不到任何影片」提示的响应，并区分列表搜索页（需命中 `.video-img-box` 卡片标题/链接中的完整 `strictCodeRegex`）与影片详情页（`finalUrl` 为 `/videos/...` 或含 `<video>`，且主标题 `<title>`/`h4`/`h1` 命中 `strictCodeRegex`），避免空搜索页回显搜索词或详情侧栏推荐卡片引发假阳性。

## 失败矩阵：允许的界面结果

| 情形 | 短视频预览 | 高清预告片 |
|---|---|---|
| 超时 | 一路超时仍等待另一路并中止超时请求；两路均失败且含超时则不写负缓存，悬停保持静态封面，下次主动悬停可重测 | 解析超时可只留下已到达线路；探测超时是未决而非判死。播放或下载各自进入现有换线或下载失败提示，不共享一个统一超时状态 |
| 部分来源失败 | 已胜出来源正常播放，不显示落败源错误，并主动中止落败源请求 | 备用域名或其他线路可接续，线路圆点分别表达探测结果；`downloadRouteMedia` 4-worker HLS 分片池遇首个失败立即中止兄弟分片请求；DMM 失败不妨碍原生或厂商线路播放，且原生/厂商缓存桶不掩盖 DMM 失败 |
| 全部失败 | 两路均为明确无源写入会话 `false`，403 写入 60 秒 `soft-miss`，瞬时错误不写负缓存；悬停保持静态封面，详情页显示无可用片段 | 自动落到 javspyl 并在 `#jhsTrDiagBar` 展示对应直连失败诊断与出口建议；无任何可切线且解析已结束时在中央态显示完整诊断，embed 本身不证明直连可用 |
| 迟到回包 | token 失效后不得切入新卡片或新弹窗；并发合流使重复调用共用同一结果，已有 Blob 不被后续结果覆盖泄漏 | `closed`、`attachSeq`、`probeToken` 使旧回调不能修改已关闭或已换线播放器；`runBackgroundProbes` 用会话级 `probedUrls` 去重而不在批间递增 `probeToken`，并以实时 URL 查找更新状态；`MEDIA_ERROR` 恢复上限 2 次后触发换线；`loadHlsClass` 在任意非成功或 `null` 返回重置 `hlsLibPromise` |
| 用户关闭或换页 | 隐藏弹窗、停止旧视频，已完成缓存保留；不承诺撤销已启动下载 | `open()` 在 `activeSession` 就绪后才调用 `JavdbAppCoverService.pause()`；播放中 `savePlaybackPos` 经 1500ms 节流并仅在 `closeModal` 强制落盘；`closeModal` 移除弹窗、销毁 HLS、清空视频与 iframe、取消下载、解绑 `keydown`/`blur`/`focus` 监听并恢复封面队列；换页复用同一关闭边界 |
| 缓存歧义 | 严格区分 `false`（明确无源）、`soft-miss`（60 秒暂拒）与未缓存（瞬时异常）；成功 URL 只保证尚未被淘汰 | 分 `{ official, direct, dmm }` 桶缓存，DMM 适用番号仅在 `dmm` 桶含已验证线路时跳过重试；原生预告存在不能推断 DMM 成功 |
