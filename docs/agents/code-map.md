# 代码地图

本文件用于定位主脚本 `JavdbEmbySkin.user.js` 中的模块与关键实现，帮助修改代码前快速找到相关分节。

用标识符或分节注释搜索后按区间阅读，不按行号定位，也不从文件开头顺序通读。规则见 [CODING_STANDARDS.md](../../CODING_STANDARDS.md) 的同名小节，浏览器验证见 [browser-checks.md](browser-checks.md) 的同名小节。决策索引见 [ADR README](../adr/README.md)；复杂子系统的模型说明见 [docs/design/](../design/)。

## 文件结构

`main` 分支主脚本 `JavdbEmbySkin.user.js` 是零构建可直跑的单一源码，同时作为 GitHub Release 完整单文件分发物。GreasyFork 发行产物由 `scripts/build-greasyfork.mjs` 与 `.github/workflows/release-greasyfork.yml` 在发版时自动切分（抽离 `styles.css`，并将位于主外层 IIFE 上方的 `@gf-split` 顶层工厂块 `__EMBY_LIB_FEATURES__` 抽离为 `lib-features.js`），推送到独立的 `gf-dist` orphan 分支与不可变 `gf-v*` Tag。主脚本整体按下面的顺序组织，具体业务模块内部再用分节注释划分子区。

1. **元数据块**：油猴声明、匹配站点、权限、跨域声明、版本与更新地址。查 `@version`、`@grant`、`@connect`。
2. **早期守卫**：主机名与鉴权页面避让先执行，随后是图片降级和网络调度等对后续模块有影响的早期逻辑。查注释「鉴权路由严格避让守卫」。
3. **基础设施**：顶层 IIFE 中的版本、内存缓存、通用工具、凭据隔离、插件注册和多语言解析。查 `VERSION`、`SECRET_CREDENTIAL_KEYS`、`PLUGIN_REGISTRY`、`DETAIL_FIELD_RES`。
4. **CSS**：`buildEmbyCSS` 集中生成皮肤样式，内部按视觉风格、布局、详情页、设置中心和各媒体弹窗继续分节。搜索 `/* ======` 起头的注释可定位大段样式。
5. **业务模块**：共享设置、搜索框防御、账号与榜单、演员与播放站、云端备份、媒体服务，以及 `FAV`、`FAVUI` 等收藏库和界面模块。查 `SET_KEYS`；每块通常有带模块名的块注释，关键函数再按职责分段。
6. **路由与生命周期**：皮肤开关、关闭复原、原生节点清理、全局观察器、SPA 路由分发和全屏视图隔离。查 `applySkin`、`removeEmbyDOM`、`observeMutations`、`checkRouteChange`。
7. **初始化入口**：末尾的 `init` 汇总启动各功能，并在文档加载状态中安排首次执行。查分节注释「初始化入口」。

## 术语与代码名

| 术语 | 代码中的名字 |
|---|---|
| 番号 | `code` |
| 作品记录 | `movies` 仓库，`newMovieRecord`；变量常写作 `m`、`v` |
| 官方元数据 | 作品记录上的 `title`、`coverThumb`、`coverLarge`、`actors`、`tags`、`director`、`maker`、`series`、`rating` 等字段 |
| 个人评分 | `userScore` |
| JAVDB 评分 | `rating`（`score`、`count`、`text`），`getMovieScore` |
| 想看/看过标记 | `reviewStatus`（`'wishlist'`、`'watched'`） |
| 元数据纠错 | `customMeta`，`getEffectiveMovie` |
| 纠错自愈 | `tryAutoHealCustomMeta` |
| 备注 | `notes` 仓库，键为 `'code:'`、`'vcode:'`、`'actor:'`、`'director:'`、`'maker:'`、`'series:'` 加 ID；`NOTE_KEY_BY_SEG`、`extractVideoCodePrefix`；旧字段 `m.notes` 经 `legacyWorkNote` 读取；`hasWorkNote`、`workNoteCodeSet` |
| 清单 | `lists` 仓库（`type: 'mine'`），`listIds`；他人清单 `getStarredLists` |
| 收藏库 | `FAV`，IndexedDB 库 `javdb_emby_fav` |
| 收藏夹 | `FAVUI` |
| 孤儿作品 | `dbPurgeOrphanMovies` |
| 预览画廊 | `gallery` 仓库，`initGalleryCollect` |
| 被动采集 | `FAV.passiveCollect` |
| 同步 | `runSync`、`syncReviewStatus` |
| 收藏女优 | `FavoriteActressManager` |
| 云端备份 | `WebDavClient`、`GitBackupClient` |
| 合并导入、覆盖导入 | `FAV.importJson` 的两种模式，`fieldRichness` |
| 脱敏备份 | `exportJSON`、`collectAllConfig`、`javdb_backup_include_auth` |
| 凭据 | `SECRET_CREDENTIAL_KEYS`，`secretGet` / `secretSet` / `secretRemove`，`APP_AUTH_KEY` |
| 登录态 | `getJavdbLoginState`（`'in'`、`'out'`、`'unknown'`） |
| 皮肤 | `STORAGE_KEY`（值为 `'1'` 时开启），`enabled`，`setEnabled`，`applySkin` |
| 皮肤开关 | `#javdb-emby-toggle`，`injectToggle` |
| 皮肤关闭复原 | `removeEmbyDOM` |
| 视觉风格 | `SET_KEYS.style`（`emby`、`glass`、`liquid`），`applyStyleTheme` |
| 液态玻璃 | `LiquidGlass` |
| 列表布局 | `SET_KEYS.layout`（`grid`、`masonry`、`dynamic-focus`），`applyLayout` |
| 瀑布流 | `WaterfallEngine` |
| 动态聚焦 | `attachDynamicFocus` |
| 卡牌倾斜 | `attachCard3D` |
| 悬停大图 | `#emby-df-preview`，`dfHoverStart`，`.dfp-inlist` |
| 已入清单卡片角标 | `FavCardBadgeManager`，`buildFavListIndex`，`buildRibbonSvg`，`.emby-fav-ribbon`，`.emby-in-list`，`favCardBadge` |
| 共演折叠徽章 | `.efav-actor-stack-badge`，`bindActorStackBadges` |
| 封面模式 | `SET_KEYS.coverMode`（`crop`、`full`、`fusion`、`hybrid`） |
| 紧凑条 | `#emby-compact-bar`，`ensureCompactBar` |
| 融合折叠态 | `cover-fusion-collapsed`，`fusionOnScroll` |
| 插件 | `PLUGIN_REGISTRY`，`isPluginEnabled` |
| 统计中心 | `StatisticsCenter` |
| 热播榜、TOP250 | `Top250ViewManager` |
| 移动端接口 | `jdforrepam.com` 的 `/api/` 路径，`APP_AUTH_KEY` |
| 拦截墙改道 | `/plans` 守卫，`isReferrerRankingPath`，`handleTop` / `handlePlayback` |
| LTX 专区 | `LtxIndexManager`、`LtxViewManager` |
| 每周推荐 | `#recommend-container`，`isRecommendList`，`applyHomeRecMode` |
| 手气不错 | `LuckyViewManager` |
| 剧照嗅探 | `PreviewSys` |
| 短视频预览 | `getPreviewVideoBlobUrl`，`dfVideoCache`，`DetailVideoPreview` |
| 高清预告片 | `HdTrailerService` |
| 无水印封面 | `JavdbAppCoverService` |
| 图床 | `detectImgHost`，`FAV.stripHost`，`FAV.resolveImg` |
| Gfriends 头像 | `GfriendsAvatarService` |
| 头像回退 | `handleImgFallback` |
| 实体悬浮卡 | `showNoteTip`，`ActressService` |
| 播放站、信息站 | `DEFAULT_PLAY_SITES`、`DEFAULT_INFO_SITES` |
| 站点模板 | `buildSitePlayUrl` |
| 片源检测 | `checkSiteAvailability` |
| 磁力验车 | `WhatslinkVerifier` |
| 筛选浮窗 | `openFilterModal` |
| 候选作品集 | `modalVids` |
| 维度 | `computeDimOpts` |
| 共演筛选、严格筛选 | `coactMode`、`tagStrictMode`、`awardStrictMode`，`strictIntersectVids` |
| 筛选组合 | `fav_filter_presets`，`mergeFilterPresetsStores`，`openSavePresetModal`，`applyFilterPreset` |
| 关联马甲 | `ActorLinkManager`，`meta.actor_links`，`mergeActorLinksStores`，`matchMovieActorsWithLinks`，`openActorLinkModal` |
| 我的关注 | `FavoriteEntityManager`，`meta.fav_entities_v1`，`mergeFavEntitiesStores`，`openFollowingPanel`，`#efav-following-btn` |

## 子系统

### 一、架构与基础设施

#### 单文件架构、元数据与版本号

- 职责：脚本的整体形态：元数据块（含 `@noframes` 与 `@grant unsafeWindow`）、顶层窗口 `window.top !== window.self` 守卫、早期主机名与鉴权路由守卫、顶层 IIFE 内的模块布局、可选功能注册、版本号与更新检查、入口初始化。
- 入口：`增强插件系统 (Plugin Registry - 置于顶层路由守卫之前，避免 TDZ)`、`Emby 设计令牌与皮肤 CSS`、`关于与说明模块`、`初始化入口`
- 关键标识符：`init`、`VERSION`、`PLUGIN_REGISTRY`、`isPluginEnabled`、`setPluginEnabled`、`applyPluginRuntime`、`log`、`buildEmbyCSS`、`compareSemver`、`checkAboutVersionUpdate`、`syncRecentChangelogOnline`、`ensureFontLinks`、`loadHlsClass`、`HLS_CDN_URL`、`__EMBY_LIB_FEATURES__`、`__embyFeatureCtx`、`lib-features.js`、`scripts/build-greasyfork.mjs`、`.github/workflows/release-greasyfork.yml`、`embySkinCSS`
- 存储：`localStorage` 的插件开关 `javdb_plugin_{id}`
- 联动：`@version` 与 `VERSION` 的回退值；新增可选功能时同改 `PLUGIN_REGISTRY` 和 `applyPluginRuntime`（由 `setPluginEnabled` 与 `resetAllSettings` 调用）里的即时生效分支；新增跨域目标时补 `@connect`；`FAVUI` 模块末尾向 `window` / `unsafeWindow` 暴露 `FAV`、`FAVUI` 的赋值；字体仅异步注入 `Material Symbols Outlined`（`#emby-font-mso`）；`buildEmbyCSS` 静态样式契约（`GF-SPLIT-CSS-STATIC`）及外置工厂模块边界（`GF-SPLIT-OUTSIDE-IIFE`，`__EMBY_LIB_FEATURES__` 与 `__embyFeatureCtx`）与 `scripts/build-greasyfork.mjs` 联动。
- 决策：[ADR-0001](../adr/0001-single-file-no-build.md)、[ADR-0038](../adr/0038-expose-fav-to-page-console.md)。
- 外部服务：`update.greasyfork.org`、`cdn.jsdelivr.net`、`fastly.jsdelivr.net`、`testingcf.jsdelivr.net`、`raw.githubusercontent.com`、`api.github.com`、`gitee.com`、`fonts.googleapis.com`、`fonts.gstatic.com`。

#### 本地存储（IndexedDB 与内存缓存）

- 职责：收藏库 IndexedDB 的连接、结构升级、批量读写与清库，榜单缓存库，以及各模块的内存镜像和会话缓存上限。
- 入口：`FAV —— 收藏夹数据模块`、`FAVUI —— 收藏夹界面模块`、`TOP250 与热播榜单管理器 (Top250ViewManager)`
- 关键标识符：`FAV`、`dbOpen`、`FAV_DB_VERSION`、`FAV_STORES_META`、`getStoreSummaryText`、`dbWriteTx`、`dbBulkWrite`、`dbBulkPut`、`dbBulkDelete`、`dbPutMovies`、`dbReplaceLists`、`dbDeleteMeta`、`mutateMovie`、`getAll`、`collectedSet`、`getGalleryState`、`ensureGalleryReady`、`broadcastFavSync`、`favSyncChannel`、`memCacheSetCapped`、`runIntegrityCheck`、`clearAll`
- 存储：IndexedDB `javdb_emby_fav`（仓库 `lists`、`movies`、`meta`、`actorGenders`、`gallery`、`notes`；`meta` 里有 `lastFullSync`、`lastImgHost`、`fav_actresses`、`fav_filter_presets`、`jhs_prev_` 前缀的剧照缓存和 Gfriends 头像索引）；IndexedDB `javdb_top250_cache`（仓库 `cache_items`，键前缀 `playback_`、`top_web_`、`top_api_`、`t250_detail_`、`movie_score_`）；`localStorage` 的 `javdbEmbyConcurrency`；跨标签页同步频道 `BroadcastChannel('javdb_emby_fav_sync')`
- 联动：新增仓库时同改 `onupgradeneeded`、`FAV_DB_VERSION`、`FAV_STORES_META`、`clearAll`、`importJSON` 覆盖模式的清空列表和 `getBackupDataObject`（设置面板 `#panel-data`、`#btn-data-clear` 与 `doImport` 通过 `getStoreSummaryText` 共用仓库清单）；写用户数据后仅在 `document` 派发 `emby-fav-changed`，由 `FAVUI` 的 `mount` 注册防抖监听（少量单番号更新经 `applyIncrementalMoviePatch` 增量补丁，否则调用 `reload`）；作品、清单、画廊、备注与筛选组合（`preset`）写入成功后经 `broadcastFavSync` 广播同源其他标签页，触发 `emby-fav-changed` / `emby-gallery-changed` / `emby-notes-changed` / `emby-presets-changed` 刷新内存镜像与界面（监听均按 `enabled` 门控）。
- 决策：[ADR-0002](../adr/0002-ranking-cache-separate-db.md)、[ADR-0038](../adr/0038-expose-fav-to-page-console.md)。

#### 网络调度层

- 职责：包装 `GM_xmlhttpRequest` 合并并发 GET 并短期备忘，`gmHttp` 上层按键共享 Promise、对瞬时过载退避重试并兜底超时。
- 入口：`全局网络调度引擎：在途 GET 请求合并去重 + 短期备忘缓存 + 指数退避重试 (NetScheduler)`、`通用安全 HTTP 请求客户端 (支持 GM_xmlhttpRequest 跨域无阻，自动回退 fetch)`。
- 关键标识符：`gmHttp`（`get` 支持第三参数 `opts`）、`gmHttpRawRequest`（转发 `anonymous` 且 `fetch` 回退带超时 `AbortController`）、`embyNetRun`、`__buildNetDedupeKey`、`__gmHeaderSig`、`__gmWrapped`、`__gmGetInFlight`、`makeSubHandle`、`__gmMemo`、`__gmMemoMaxLen`、`__gmMemoExclude`、`__gmRawXhr`、`netTimeoutRace`。
- 联动：直接用 `__gmRawXhr` 的 `HdTrailerService`、`JavdbAppCoverService`；靠 `Authorization` 旁路的 `WebDavClient._authHeaders`、`GitBackupClient.buildHeaders`；URL 加时间戳的 `LuckyViewManager`；需要 `anonymous` 的 `WhatslinkVerifier`；元数据块的 `@connect`。
- 决策：[ADR-0035](../adr/0035-two-layer-request-coalescing.md)。
- 设计：`docs/design/network-scheduler.md`。

### 二、用户数据

#### 个人评分与 JAVDB 评分

- 职责：区分个人评分 `userScore` 与 JAVDB 评分 `rating`，规定各写入路径的取值、清除与合并规则，以及卡片评分浮层向 JAVDB 提交评分。
- 入口：`FAV —— 收藏夹数据模块`（`detectPageUserScore`、`applyDetail`、`handleReviewWrite`、`importJSON`）、`详情页预览视频悬停播放控制器 (Detail Video Preview)`（卡片评分浮层 `showCoverRatingModal`、`updateCoverReviewStatus`、`attachCoverStatusAndPreview` 位于这一节之后、下一个分节注释之前）、`多语言 DOM 解析统一助手（兼容 繁中 / 简中 / English / 日本語，见 docs/adr 0018）`（`parseJavdbRatingText`）
- 关键标识符：`userScore`、`validUserScore`、`rating`、`detectPageUserScore`、`parseReviewScore`、`handleReviewWrite`、`showCoverRatingModal`、`updateCoverReviewStatus`、`applyDetail`、`syncReviewStatus`、`parseJavdbRatingText`、`getMovieScore`、`scoreMemCache`
- 存储：`movies` 仓库的 `userScore`、`rating`、`reviewId` 字段；`javdb_top250_cache` 的 `movie_score_` 键
- 联动：`syncReviewStatus` 的五个星级分桶（清单、想看/看过标记与收藏女优同步）；`importJSON` / `mergeMovieRecords` 的评分合并（云端备份与合并导入）；`dbPurgeOrphanMovies` 的豁免条件（登录态与孤儿清洗）；TOP250 回写 `movies` 时继承 `userScore`（排行榜与 TOP250）。
- 设计：`docs/design/sync.md`（个人评分分桶及其完整性）。


#### 被动采集与用户数据保护

- 职责：用户打开详情页时用当前文档刷新在库作品的官方字段和标记，维护元数据纠错差异层与自愈，并统一各删除路径的用户资产保留判定。
- 入口：`FAV —— 收藏夹数据模块`、`元数据自定义纠错与自愈引擎`、`元数据自定义与纠错自愈引擎 (Metadata Editor & Self-Healing UI)`、`风格两级设置系统`（设置中心，含 `renderFullMetaCorrectList`、`runBatchCloudCheck`）
- 关键标识符：`passiveCollect`、`runPassiveCollect`、`applyAndCommitListChange`、`diffDetail`、`fillDetailFromPage`、`tryAutoHealCustomMeta`、`getEffectiveMovie`、`isValidDetailHref`、`normCodeKey`、`resolveDetailHrefByCode`、`hasWorkNote`、`workNoteCodeSet`、`legacyWorkNote`、`syncWithSaveListModal`、`renderFullMetaCorrectList`、`runBatchCloudCheck`、`setupDetailMetaEditor`、`normalizeMultilingualMeta`、`invalidateLocaleCache`、`getResolvedLibLocale`、`ensureOfficialTagsLoaded`、`getCachedOfficialTagMap`、`fetchOfficialTagsDict`、`official_tags_dict_v1`、`SET_KEYS.favLibLocale`
- 存储：`movies` 仓库的 `customMeta`、`customCover`、旧版 `notes` 字段；`notes` 仓库中 `code:` 前缀的作品备注
- 联动：新增删除作品记录的路径要复用四项保留判定和删除前复核；不在库作品的页面数据落在 `Top250ViewManager.cacheMovieDetail`；`passiveCollect` 的调用点在 `init`、`restructureDetail` 和 `checkRouteChange`。
- 决策：[ADR-0007](../adr/0007-custom-meta-overlay.md)。
- 设计：`docs/design/sync.md`（单页观察的边界）。


#### 登录态与孤儿清洗

- 职责：从页面 DOM 推断登录三态，拦截未登录时的写操作与同步，识别写请求和同步读请求落到登录页的情况，并清理无归属的作品记录。
- 入口：`全局基础工具函数（HTML转义与安全实体属性解析）`（`getJavdbLoginState`）、`FAV —— 收藏夹数据模块`（`dbPurgeOrphanMovies`、`throttledFetch`）、`FAVUI —— 收藏夹界面模块`（`reload` 触发自动清洗）、`风格两级设置系统`（`#btn-data-purge`）
- 关键标识符：`getJavdbLoginState`、`isJavdbUserLoggedIn`、`dbPurgeOrphanMovies`（含 `returnDetail` 明细对象 `{ total, pureOrphans, unlinkedStatus }`）、`workNoteCodeSet`、`legacyWorkNote`、`throttledFetch`、`LOGIN_REQUIRED`、`updateCoverReviewStatus`、`remoteToggleFavorite`、`handleCircleClick`、`openNativeSaveList`、`attachCoverStatusAndPreview`
- 联动：新增写 JAVDB 或写本地清单、标记、关注的入口时，UI 层和底层函数各加 `isJavdbUserLoggedIn()` 检查；JAVDB 导航栏改版时同步核对 `getJavdbLoginState` 的选择器和登出文字（多语言页面解析）。
- 决策：[ADR-0020](../adr/0020-tri-state-login-detection.md)、[ADR-0041](../adr/0041-orphan-purge-exemptions.md)。

#### 云端备份与合并导入

- 职责：导出完整备份快照，本地 JSON 文件导入（合并或覆盖），以及 WebDAV / Git 云端备份的上传与「恢复导入」时的数据合并规则。
- 入口：`FAV —— 收藏夹数据模块`（其中的 `影片：一次性建索引 → 内存合并 → 批量写回`）、`Git 云端备份与恢复客户端 (支持 GitHub / Gitee 等标准 REST API)`、`WebDAV 云端备份与恢复客户端`
- 关键标识符：`importJSON`、`mergeMovieRecords`、`validUserScore`、`normalizeMovieImgPaths`、`normalizeGalleryImgPaths`、`fieldRichness`、`FAV_STORES_META`、`getStoreSummaryText`、`getBackupDataObject`、`exportJson`、`exportJSON`、`doImport`、`openCloudBackupListModal`、`collectActorGenderPairs`、`encodeUtf8ToBase64`、`WebDavClient`、`GitBackupClient`、`restoreAllConfig`
- 存储：读写 `javdb_emby_fav` 的全部六个仓库；备份文件顶层字段 `app`、`lists`、`movies`（旧名 `videos`）、`gallery`、`actorGenders`、`notes`、`meta`、`__config`
- 联动：`__config` 的收集与恢复（`collectAllConfig`、`restoreAllConfig`，凭据与备份安全）；新增仓库时同改 `FAV_STORES_META`、`getBackupDataObject`、`importJSON` 的覆盖清空列表和合并逻辑；新增用户资产字段时加入受保护字段回填。
- 决策：[ADR-0025](../adr/0025-merge-richness-base-protected-fields.md)。
- 设计：`docs/design/merge-import.md`。
- 外部服务：`api.github.com`、`gitee.com`。Git API 域名由用户配置，恢复时的下载域名由接口返回的 `download_url` 决定，GitHub 通常是 `raw.githubusercontent.com`；WebDAV 域名由用户配置。

#### 凭据与备份安全

- 职责：把 Git / WebDAV / 移动端令牌及选填 DMM API 凭据隔离在 GM 存储，备份导出导入时过滤凭据和云端备份地址，管理设置面板凭据输入框的清空与回填，并提供 HTML 转义和链接白名单。
- 入口：`敏感凭据油猴沙箱隔离层 (Secret Credential Sandbox - secretGet / secretSet)`、`全局基础工具函数（HTML转义与安全实体属性解析）`、`搜索与凭据自动填充防御`、`FAV —— 收藏夹数据模块`（`collectAllConfig`、`restoreAllConfig` 在其中的「导入导出」段）、`风格两级设置系统`（设置面板的凭据框与备份开关）。
- 关键标识符：`secretGet`、`secretSet`、`secretRemove`、`SECRET_CREDENTIAL_KEYS`、`BACKUP_EXTRA_SETTING_KEYS`、`getBackupSettingKeys`、`collectAllConfig`、`restoreAllConfig`、`getBackupDataObject`、`markCredPurged`、`credInputValue`、`fillCredInput`、`purgeCredentialsFromDOM`、`escapeHtml`、`safeHref`、`handleBackupAuthChange`。
- 存储：GM 存储 `SECRET_GM_PREFIX` 加 `javdb_git_token`、`javdb_webdav_pass`、`APP_AUTH_KEY`、`javdb_dmm_api_id`、`javdb_dmm_affiliate_id`；`localStorage` 的 `javdb_webdav_url`、`javdb_webdav_user`、`javdb_git_api_url`、`javdb_git_repo`、`javdb_git_branch`、`javdb_backup_include_auth`、`jb_jdsignature`；显式设置白名单 `getBackupSettingKeys()`（`SET_KEYS` 加上 `BACKUP_EXTRA_SETTING_KEYS`）随备份导出与导入；勾选含凭据时 `__config` 另附 `dmmApi`（恢复时仅非空覆盖）。
- 联动：新增设置项须纳入 `SET_KEYS` 或 `BACKUP_EXTRA_SETTING_KEYS` 才会进入 `getBackupSettingKeys()`；`Top250ViewManager` 的 `loginAccount` / `showLoginModal`（移动端令牌写入）；`HdTrailerService` 的 `searchDmmContentIds` 与设置中心 `#panel-sites` 的 `#dmm-api-id` / `#dmm-affiliate-id`；抽屉登出的 `secretRemove`；`StatisticsCenter` 的 `tokenPreview`；`importJSON` 的用户数据合并（云端备份与合并导入子系统）；`WebDavClient`、`GitBackupClient` 带 `Authorization` 头。
- 决策：[ADR-0009](../adr/0009-credentials-in-gm-storage.md)、[ADR-0040](../adr/0040-credential-inputs-text-with-css-mask.md)。

### 三、JAVDB 账号、同步与榜单

#### 清单、想看/看过标记与收藏女优同步

- 职责：抓取用户的清单、想看/看过列表和评分分桶页、收藏女优页，只在抓取完整时收敛本地数据；处理用户点击触发的标记和演员收藏写入；为评论与相关清单提供无限加载。
- 入口：`FAV —— 收藏夹数据模块`（`runSync`、`syncReviewStatus` 等）、`FavoriteActressManager`、`ReviewListInfiniteManager`、`详情页预览视频悬停播放控制器 (Detail Video Preview)`（其中的「快捷标记与预览大图挂载与事件」段，`updateCoverReviewStatus` 在此）、`FAVUI —— 收藏夹界面模块`（`openCollectModal`、`openSyncListSelect`）。
- 关键标识符：`runSync`、`runPool`、`pendingFetchAborts`、`syncReviewStatus`、`fetchReviewVideos`、`findReviewNextPage`、`throttledFetch`、`isSameListFinalUrl`、`protectedListIds`、`fetchAllListIndex`、`syncListMeta`、`syncSaveListModalObserver`、`parseListLink`、`getStarredLists`、`updateCoverReviewStatus`、`FavoriteActressManager`（`ensureLoaded`、`reloadFromDb`、`resetMemory`、`markBadges`、`starIdNamesMap`、`uncollectedStarIds`、`isLikelyStarId`）、`remoteToggleFavorite`、`ReviewListInfiniteManager`（`init`、`teardown`）。
- 存储：IndexedDB `movies`（`listIds`、`reviewStatus`、`userScore`、`listSyncedAt`、`reviewSyncedAt`）、`lists`、`meta`（`lastFullSync`、`fav_actresses`）、`notes`（`workNoteCodeSet` 读取）；`localStorage` 的 `LAST_SYNC_KEY`、`LAST_ATTEMPT_KEY`、`LAST_ONLINE_COUNT_KEY`、`efavSyncSelList`、`javdbEmbyConcurrency`（旧版 `javdb_fav_actresses` 启动时迁入 `meta.fav_actresses`）。
- 联动：被动采集与用户数据保护（`workNoteCodeSet`、`legacyWorkNote`）；登录态与孤儿清洗；本地存储（`dbBulkWrite`、`dbReplaceLists`、`clearAll` 调 `FavoriteActressManager.resetMemory`，`importJSON` 并集写回后调 `reloadFromDb`）；演员资料（`ActressService.getAliases`）；SPA 路由（`checkRouteChange` 触发 `syncListMeta`、`harvestFromDoc`、`autoHarvestActorPage`）；`FAV.installListIntercept` 写入的 `listSyncedAt`。
- 决策：[ADR-0046](../adr/0046-sync-completeness-scope.md)。
- 设计：`docs/design/sync.md`。
- 外部服务：评论与相关清单无限加载使用 `ReviewListInfiniteManager` 访问 `jdforrepam.com` 的移动端接口。

#### 排行榜与 TOP250

- 职责：接管 TOP250 与热播榜入口，按网页会话优先、移动端令牌兜底加载榜单，后台用移动端接口补全详情并只回写已收藏作品。
- 入口：`TOP250 与热播榜单管理器 (Top250ViewManager)`、`路由变化监听（javdb 局部刷新）`（`normalizeRankingHash` 与排行榜点击拦截）、`规避 JAVDB 服务端 302 重定向至 /plans/ypay 的 VIP 拦截墙（仅皮肤开启、非会员且开启绕过限制时生效）`、`首页 / 手氣不錯 / 收藏夹 切换（顶层函数，供 buildChrome 与 FAVUI.filterByDetail 跨闭包调用）`（`switchTab` 写 hash、离开时 `abortSync`）。
- 关键标识符：`Top250ViewManager`、`unmount`、`loadData`、`top250LoadSeq`、`top250ReloadPending`、`cachedBoardAwardName`、`topSyncCooldown`、`#t250-partial-banner`、`fetchFullTop`、`fetchTop`、`fetchOfficialTop`、`fetchTopViaMobileApi`、`fetchPlayback`、`fetchOfficialPlayback`、`fetchPlaybackViaMobileApi`、`classifyMobileJwtError`、`parseOfficialRankingDoc`、`switchMode`、`syncTop250Details`、`processScoreQueue`、`updateImgServer`、`loginAccount`、`showLoginModal`、`abortSync`、`hookNativePage`、`isReferrerRankingPath`、`normalizeRankingHash`。
- 存储：IndexedDB 库 `javdb_top250_cache` 的仓库 `cache_items`（键前缀 `playback_`、`top_web_`、`top_api_`、`t250_detail_`、`movie_score_`）；GM 存储 `APP_AUTH_KEY`；`localStorage` 的 `javdbEmbyConcurrency`、`jb_jdsignature`；收藏库 `movies`（只回写已收藏作品）。
- 联动：VIP 302 规避（`/plans` 守卫、`reviewListInfinite` 插件、`isJavdbVipUser`）；`ReviewListInfiniteManager.getSignature`；`FAVUI.buildCard` 与 `FAVUI.openFilterModal('top250')`；`buildHomeTabs` 按 hash 恢复视图；`removeEmbyDOM` 调用 `Top250ViewManager.unmount()`（`fetchFullTop` 在分页间核对 `expectedSeq` / `enabled` / `currentContainer` 提前中止）；凭据与备份安全（令牌存取）。
- 决策：[ADR-0002](../adr/0002-ranking-cache-separate-db.md)、[ADR-0011](../adr/0011-top250-web-session-first.md)。
- 外部服务：`jdforrepam.com`。

#### 拦截墙改道与播放站

- 职责：非会员被服务端 302 到 `/plans` 会员页时，按查询串、点击意图与来路地址把页面改道到 LTX 标签页或脚本接管的榜单宿主页；详情页多源外部播放按钮、播放站与信息站配置、片源在线检测。
- 入口：`增强插件系统 (Plugin Registry - 置于顶层路由守卫之前，避免 TDZ)`、`规避 JAVDB 服务端 302 重定向至 /plans/ypay 的 VIP 拦截墙（仅皮肤开启、非会员且开启绕过限制时生效）`、`外部播放站点服务 (预设站点 + 用户自定义网址)`、`番号信息站点服务 (JAVBUS, JAVLib, FANZA動画, JAVtxt, LTXlib, FC2CMADB)`、`播放站点 LOGO 色彩实时提取与自适应渲染引擎 (动态 Canvas 采样 + GM 跨域穿透 + 本地持久化缓存)`、`路由变化监听（javdb 局部刷新）`
- 关键标识符：`findUserAccountDropdown`、`USER_MENU_KEYWORDS`、`isJavdbVipUser`、`isLtxRouteText`、`isReferrerRankingPath`、`getReferrerPathname`、`isRankingPathText`、`PLANS_INTENT_KEY`、`recordPlansRedirectIntent`、`clearPlansRedirectIntent`、`consumePlansRedirectIntent`、`resolvePlansRedirectTarget`、`onPlansIntentClick`、`checkRouteChange`、`sanitizeSiteConfigs`、`DEFAULT_PLAY_SITES`、`getPlaySiteConfigs`、`extractFc2NumericId`、`buildSitePlayUrl`、`buildInfoSitesHtml`、`buildDetailPlayDropdownHtml`、`bindPlayDropdownEvents`、`checkSiteAvailability`、`sendProbe`、`abortPlaySiteProbes`、`playProbeAbortCtrl`、`evaluateJableHtml`、`strictCodeRegex`、`extractNativePlayInfo`、`rebuildDetailPlayButton`
- 存储：`localStorage` 键 `javdb_play_sites`、`javdb_info_sites`、`javdb_preferred_play_site`、`javdb_is_vip`（脚本只读）；`sessionStorage` 键 `jhs_pending_plans_target`（`PLANS_INTENT_KEY`，15 秒单次点击意图）；插件开关 `javdb_plugin_reviewListInfinite`、`javdb_plugin_otherSite`、`javdb_plugin_infoSites`；会话内存 `siteAvailabilityCache`（`memCacheSetCapped` 上限 2000 条）。
- 联动：`handleTop` / `handlePlayback` 的识别在 `Top250ViewManager.hookNativePage`（接管 `/plans` 时同步校验 `reviewListInfinite` 与 `!isJavdbVipUser()`）、`checkRouteChange`、`applySkin`（TOP250 子系统）；LTX 按钮的点击拦截在 `LtxViewManager.initClickGuards`；`bindRankingClickGuard` 在 `documentElement` 捕获阶段注册 `onPlansIntentClick` 并由 `unbindRankingClickGuard` 解绑清理；备份的 `collectAllConfig` / `restoreAllConfig`（`playSites`、`infoSites` 和设置白名单，经 `sanitizeSiteConfigs` 做结构校验）；设置中心「外部网站」页的 `renderFullSiteList`、`renderFullInfoSiteList`；站点 Logo 加载失败的降级在 `handleImgFallback`；`setPluginEnabled` 的 `otherSite` 分支调用 `rebuildDetailPlayButton`。
- 决策：[ADR-0012](../adr/0012-plans-wall-early-redirect.md)、[ADR-0039](../adr/0039-editable-site-templates.md)。
- 设计：`docs/design/media-sources.md`。
- 外部服务：`DEFAULT_PLAY_SITES` 的当前模板域名为 `123av.com`、`njavtv.com`、`www.njav.com`、`njavtv.blog`、`missav.live`、`jable.tv`、`netflav.com`、`supjav.com`、`www.bestjavporn.com`、`javmenu.com`、`www.av01.media`、`theav.xyz`、`jav.guru`、`www.javmost.ws`、`javtrailers.com`、`javfilms.com`、`avpreview.com`、`javsubtitled.com`、`7mmtv.sx`、`avmates.com`、`hohoj.tv`、`cn.xsz-av.com`、`javday.app`、`www.javrate.com`、`javhd.today`。`DEFAULT_INFO_SITES` 使用 `www.javbus.com`、`www.javlibrary.com`、`www.dmm.co.jp`、`javtxt.com`、`ltxlib.dpdns.org`、`fc2cmadb.com`（仅 FC2 作品展示，直链 `/articles/{fc2_id}`）。站点 Logo 降级到 `icons.duckduckgo.com`；用户自定义模板可以使用其他域名。

#### Rails 会话、登出与 CSRF/Referer

- 职责：鉴权页面整体避让，图片元素级免 Referer，抽屉登出走 Rails 原生流程并清理本地令牌，代点原生带确认的链接。
- 入口：IIFE 开头的鉴权路由守卫（注释「鉴权路由严格避让守卫」）、`元素级 Referrer 免疫守卫：根治 c0.jdbstatic.com 等图床 403 Forbidden 防盗链阻断`、`原版账号菜单提取：从隐藏的 javdb navbar 中找到用户相关的菜单项，`、`构建左侧抽屉 + 顶部栏`、`路由变化监听（javdb 局部刷新）`、`详情页数据提取与构建`（`handleCircleClick`）。
- 关键标识符：`isAuthRoute`、`ensureImageNoReferrer`、`observeMutations`、`bindRankingClickGuard`、`unbindRankingClickGuard`、`buildAccountMenuHtml`、`buildChrome`、`.emby-logout-action`、`getJavdbLoginState`、`isJavdbUserLoggedIn`、`handleCircleClick`、`findLiveNativeReviewButton`、`extractReviewButtons`。
- 存储：登出时删除 `localStorage` 遗留键 `jb_saved_username`、`jb_appAuthorization`，并经 `secretRemove` 清除 GM 存储里的 `APP_AUTH_KEY`。
- 联动：DOM 观察器（`observeMutations` 的新增节点扫描）；登录态与孤儿清洗（`getJavdbLoginState` 三态）；凭据与备份安全（`secretRemove`）；`removeEmbyDOM` 还原图片 `referrerpolicy` 并解绑排行榜点击拦截；年龄弹窗与搜索框清理都排在鉴权守卫与 `enabled` 检查之后。
- 决策：[ADR-0014](../adr/0014-element-level-no-referrer.md)。

#### LTX 专区

- 职责：从 `/tags?c7=390` 维护本地 LTX 作品索引，据此给卡片加「✦ LTX」角标、提供页内与收藏夹 LTX 筛选和首页 LTX 滑轨，并在详情页确认收录后标注 LTX 磁力行。
- 入口：`LTX 影片专区索引管理器 (LtxIndexManager)`、`LTX 专区全景视图管理器 (LtxViewManager - 多合一综合全景架构)`、`LTX 影片全景交互与紫晶霓虹徽章`、`番号信息站点服务 (JAVBUS, JAVLib, FANZA動画, JAVtxt, LTXlib)`
- 关键标识符：`LtxIndexManager`、`LtxIndexManager.sync`、`LtxIndexManager.ensureFresh`、`fetchTagPage`、`parseItemsFromDoc`、`harvestCurrentDoc`、`harvestDetailDoc`、`harvestFromMovies`、`addEntries`、`isMovieLtx`、`hasLtxCategory`、`isLtxCategoryItem`、`isExplicitLtxText`、`extractSlug`、`LtxViewManager`、`applyToItem`、`toggleFilter`、`resetFilter`、`updateNativeFilterButton`、`initClickGuards`、`renderHomeRail`、`enhanceDetailPage`、`teardown`、`FAVUI.syncLtxPluginUI`、`#efav-ltx-btn`
- 存储：`INDEX_KEY`（有 GM 存储时仅存 `GM_setValue` 并清理旧 `localStorage` 副本，无 GM 存储或写入失败时回退 `localStorage`，不在 `SET_KEYS`，不进备份；含 `needsFull` 缺口补齐标记、`fullTs` 全量校准时间戳与 `tagCount` 标签页全量基线）；`localStorage` 键 `jhs_ltx_rail_collapsed`、`jhs_ltx_last_fail_at`、`jhs_ltx_rate_limit_at`；插件键 `javdb_plugin_ltxFeature`、`javdb_plugin_ltxInPageFilter`、`javdb_plugin_ltxRail`；收藏夹的 `state.ltxOnly` 随 FAVUI 的 `STATE_KEY` 存在 `sessionStorage`。
- 联动：`enhanceCardItem` 与收藏夹卡片渲染调用 `applyToItem`；`restructureGrid` 末尾调用 `renderHomeRail`、`updateNativeFilterButton`；`renderHomeRail` 在 `.jhs-ltx-rail-container` 上委托悬停事件接入 `dfHoverStart` / `dfPopupHide`（兼容 `.rail-cover` 与 `.rail-code` / `.rail-title`）以复用全局悬停大图与悬停预览视频；`WaterfallEngine` 的 `visibleItems` 排除非命中卡片；`SKIN_CHROME_SEL` 与 `removeEmbyDOM` 里的 `jhs-ltx-rail` 和 `LtxViewManager.teardown()`；`setPluginEnabled` 的 `ltxFeature`（同步调用 `LtxViewManager.teardown()` / `FAVUI.syncLtxPluginUI()` / `WaterfallEngine.refresh()` / `enhanceDetailPage()`）、`ltxInPageFilter`（关闭时调用 `LtxViewManager.resetFilter()`）与 `ltxRail` 分支；`LtxIndexManager.sync`（及 `ensureFresh` / `idleTimer` / `requestIdleCallback`）核对 `enabled && isPluginEnabled('ltxFeature')`、`needsFull` 缺口标记与冷却窗；`applySkin` 与 `checkRouteChange`（后者调用 `LtxViewManager.resetFilter()` 并触发 `ensureFresh`）；`DEFAULT_INFO_SITES` / `getInfoSiteConfigs` 的 ltxlib 模板；`/plans` 守卫与 `isLtxRouteText`；收藏夹工具栏 `#efav-ltx-btn` 与筛选管线。
- 决策：[ADR-0034](../adr/0034-ltx-local-index-from-tag-list.md)。

### 四、皮肤生命周期与原生页面

#### SPA 路由与皮肤生命周期

- 职责：负责脚本启动、皮肤开关（一次性注入与整体复原），以及无刷新换页的识别和按新页面重建。
- 入口：`初始化入口`、`皮肤启用 / 关闭`、`还原：移除所有注入的 Emby 结构，恢复 javdb 原样`、`路由变化监听（javdb 局部刷新）`、`页面路由分发`、`浮动开关按钮`、`皮肤切换过渡遮罩（解决瞬间切换的生硬感与卡顿感知）`
- 关键标识符：`init`、`setEnabled`、`applySkin`、`removeEmbyDOM`、`clearDelayedSkinTimers`、`checkRouteChange`、`pageKey`、`restructureCurrent`、`buildDetailRoot`、`removeDetailDom`、`syncNativeOverlayGuard`、`NATIVE_OVERLAY_SEL`、`setupFancyboxGuard`、`teardownFancyboxGuard`、`normalizeRankingHash`、`window.__embyHistoryHooked`、`InfiniteScrollSnapshot`、`InfiniteScrollManager.stop`、`InfiniteScrollManager.flushPos`、`ListCardNewTabManager`、`ListCardNewTabManager.restoreAll`、`ReviewListInfiniteManager.teardown`、`Top250ViewManager.unmount`、`LtxViewManager.teardown`、`WhatslinkVerifier.close`、`DetailVideoPreview.destroy`、`FAVUI.teardownGalleryCollect`、`FAVUI.closeGalleryLightbox`、`dfUnbindGlobalListeners`、`unbindRankingClickGuard`、`abortPlaySiteProbes`、`resetAllSettings`
- 存储：`STORAGE_KEY`（`localStorage`，值为 `'1'` 时皮肤开启）；插件开关 `javdb_plugin_listOpenNewTab`（默认关闭）；`sessionStorage` 键 `jhs_inf_snap_idx_v1`、`jhs_inf_snap_v1_*`、`jhs_inf_pos_v1_*`（无限加载返回原地恢复快照与视口锚点）
- 联动：脚本入口的域名守卫与鉴权路由守卫（开启态下 `checkRouteChange` 切入鉴权路由刷新，离开详情页时调用 `DetailVideoPreview.destroy()`、`dfPopupHide(true)`、`removeDetailDom()` 与 `ReviewListInfiniteManager.teardown()`）；新增注入节点（含 `#emby-font-*` 字体与样式节点）、皮肤定时器（经 `clearDelayedSkinTimers` 回收）、监听、Observer 或 `<html>` 状态类时登记到 `removeEmbyDOM`（自管浮层还要加入 `SKIN_CHROME_SEL`）；`applySkin` 调用的 `buildChrome`、`applySettings`、`setupFancyboxGuard`、`setupNativeOverlayGuard`、`bindRankingClickGuard`、`dfBindMouse`、`FAVUI.initGalleryCollect`；换页分支里的 `InfiniteScrollManager.stop`、`InfiniteScrollManager.init`、`FAV.passiveCollect`、`Top250ViewManager.hookNativePage`、`LtxIndexManager.ensureFresh`，这些入口需保持幂等。
- 决策：[ADR-0008](../adr/0008-route-events-history-wrap.md)。

#### DOM 观察器与递归守卫

- 职责：用一个常驻的全局 `childList` 观察器发现 JAVDB 异步加载的内容，滤掉脚本自身的变化后防抖触发详情页或列表页的增量重建；局部观察器跟随原生想看/看過按钮的状态。
- 入口：`路由变化监听（javdb 局部刷新）`（`SKIN_CHROME_SEL` 与 `observeMutations` 所在）、`详情页数据提取与构建`（`setupReviewRefresh`）、`主页公告栏（最新網址/最新网址）隐藏`、`顶部及内容广告位（纯推广 / 磁链评论区广告）全面隐藏`
- 关键标识符：`observeMutations`、`SKIN_CHROME_SEL`、`SKIN_INJECTED_CHILD_SEL`、`allInsideSkinChrome`、`hasRelevantPageMutation`、`restructureDetail`、`restructureGrid`、`setupReviewRefresh`、`reviewRefreshObserver`、`syncCircleActiveByType`、`hideJavdbAnnouncement`、`announceFallbackDone`
- 联动：回调里依次调用的 `ensureImageNoReferrer`、`tryAgeGate`、`sanitizeSearchInputs`（排除 `SKIN_INJECTED_CHILD_SEL` 后仅扫描非皮肤 chrome 的 `addedRoots`）、`hideJavdbAds` 属于其他子系统；新增自管浮层或面板时同时改 `SKIN_CHROME_SEL` 与 `removeEmbyDOM` 的清理列表；`announceFallbackDone` 由 `checkRouteChange` 在换页时复位。
- 决策：[ADR-0006](../adr/0006-childlist-observer-region-filter.md)。

#### 首次运行零侵入与搜索框防误填

- 职责：决定皮肤是否激活并提供左下角切换按钮，划定皮肤关闭时仅运行的无 DOM 侵入后台任务；改写搜索框属性、清空浏览器误填的账号，在搜索提交和页面卸载时清空凭据输入框，克隆原生搜索栏作为搜索弹窗。
- 入口：`初始化入口`、`浮动开关按钮`、`皮肤启用 / 关闭`、`搜索与凭据自动填充防御`、`搜索弹窗：点击搜索框 → 屏幕正中，内容模糊为背景，仅突出搜索框`、`路由变化监听（javdb 局部刷新）`（`observeMutations` 与 `checkRouteChange`）；CSS 区的 `搜索弹窗（点击搜索框 → 屏幕正中，内容模糊为背景）`。`STORAGE_KEY` 和 `enabled` 声明在 `增强插件系统 (Plugin Registry - 置于顶层路由守卫之前，避免 TDZ)` 分节的上方。
- 关键标识符：`STORAGE_KEY`、`enabled`、`init`、`setEnabled`、`injectToggle`、`collectMatchedTargets`、`sanitizeSearchInputs`、`purgeCredentialsFromDOM`、`buildSearchModal`、`openSearchModal`、`dedupeClonedIds`、`wireSearchClone`、`bindSlashSearchShortcut`。
- 存储：`localStorage` 的 `STORAGE_KEY`（`'1'` 开启，`'0'` 或不存在为关闭）；右键切换风格写 `SET_KEYS.style`。DOM 上的状态标记：搜索框的 `data-autofill-guarded`、`data-user-edited`，搜索表单的 `data-search-guarded`，克隆表单的 `data-clone-submit-guarded`，凭据框的 `data-purged`。
- 联动：
  - 关闭态清单（OFF-STATE-FEATURE-REGISTER）：严格执行关闭态零原生 DOM 改动与零导航拦截（仅注入左下角切换开关 `#javdb-emby-toggle` 及其样式 `#javdb-emby-toggle-css`）。关闭态仅运行不触及原生 DOM、不改写跳转且不弹出 UI 提示（`showToast` 门控于 `enabled`）的后台采集与同步钩子：`FAV.passiveCollect`、`FAV.installListIntercept`、`FAV.syncListMeta`、`FavoriteActressManager` 的 `ensureLoaded`、`harvestFromDoc`、`autoHarvestActorPage`、`autoSync`；另有两项已登记例外：① 关闭态续行例外：`JavdbAppCoverService` 在非首次安装（`STORAGE_KEY` 或 `javdb_plugin_javdbAppCover` 非空）且 `javdbAppCover` 开启时继续于非鉴权原生页面替换无水印封面（`init`、`checkRouteChange`、`removeEmbyDOM` 均调 `sync()`）；② 运行时关闭例外（#72）：关闭皮肤前由 `InfiniteScrollManager` 已追加进原生 `.movie-list` 的跨页卡片及替换后的分页条保持留在页面直到下次刷新或换页（`removeEmbyDOM` 调用 `InfiniteScrollManager.stop()` 立即停止后续加载）。`sanitizeSearchInputs`、`ensureImageNoReferrer`、`startAgeGate`/`tryAgeGate`、`injectMagnetVerifyButtons`、`LtxViewManager`、`ReviewListInfiniteManager`、`autoBlockJavdbTranslate`、`Top250ViewManager.hookNativePage`、顶层 `/plans` 守卫、`bindRankingClickGuard`、`FAVUI.initGalleryCollect` 与 `GfriendsAvatarService.ensureLoaded` 均只在皮肤开启时激活。
  - 鉴权路由守卫在 IIFE 开头、所有注入之前（Rails 会话、登出与 CSRF/Referer）；开关过程和关闭复原走 `applySkin` 与 `removeEmbyDOM`，`#emby-search-modal` 在后者的移除列表里（皮肤生命周期）。
  - 新增脚本自建搜索框时，同步 `sanitizeSearchInputs` 的选择器；现有的是 `FAVUI.mount` 的收藏夹工具栏、`openFilterModal` 的 `.dim-search-inp`、`openActorSearchPopover` 的 `#actor-search-inp`、`buildFullSettingsDialog` 的 `#meta-correct-search` 与画廊工具栏的 `input[name="gallery_filter"]`。
  - 新增凭据框时，同步 `purgeCredentialsFromDOM` 的 id 列表和 `closeSettingsPanel`（凭据与备份安全）；现有的是 `#wd-user`、`#wd-pass`、`#git-token`、`#dmm-api-id`、`#dmm-affiliate-id`、`#t250-login-user`、`#t250-login-pass`、`#t250-token-input`。
  - 右键切换风格调用 `applyStyleTheme`、`syncSettingsControls`（视觉风格）。
- 决策：[ADR-0017](../adr/0017-skin-opt-in-strict-activation.md)。

#### 年龄弹窗

- 职责：在皮肤开启时预写 `over18=1` Cookie 让服务端不再输出年龄确认，并移除当前页已有的年龄模态层、解除 `<html>` 的 `is-clipped` 滚动锁定，不点击任何链接。
- 入口：`年龄弹窗自动点击与免拦截通行`（`writeAgeGateCookieOnce`、`tryAgeGate`、`startAgeGate`）；`初始化入口`（`applySkin(true)` 调用 `startAgeGate`，以及文件末尾 `document.readyState === 'loading'` 仅在 `enabled` 分支里的 `tryAgeGate`）；`路由变化监听（javdb 局部刷新）`（`observeMutations` 回调在 `if (!enabled) return;` 之后的 `tryAgeGate`）。
- 关键标识符：`writeAgeGateCookieOnce`、`ageGateCookieAttempted`、`tryAgeGate`、`startAgeGate`、`clearDelayedSkinTimers`、`.over18-modal`、`.modal a[href*="/over18"]`、`is-clipped`、`observeMutations`、`init`。
- 存储：Cookie `over18`（写入 `over18=1; path=/; max-age=315360000; SameSite=Lax`，不设 `domain`，每个镜像主机各写一次；页面内 `ageGateCookieAttempted` 防止 HttpOnly 阻断后重复写 Cookie）。
- 联动：DOM 观察器与递归守卫（`observeMutations` 回调里的 `tryAgeGate` 在 `if (!enabled) return;` 与 `isAuthRoute()` 之后执行并保持常数开销）；Rails 会话、登出与 CSRF/Referer（入口的鉴权路由正则决定哪些页面不运行年龄弹窗处理）；`removeEmbyDOM` / `applySkin` 调用 `clearDelayedSkinTimers` 回收 `ageGateTimer`。三个调用点（`applySkin(true)`、`observeMutations`、`loading` 分支）均受 `enabled` 门控。
- 决策：[ADR-0016](../adr/0016-age-gate-cookie-instead-of-click.md)。

#### 官方 App 推广条拦截

- 职责：皮肤开启时隐藏 JAVDB 的官方 App 下载推广条和站内广告位（词边界类名 CSS 规则加增量/按路由限次文案启发式），关闭皮肤时恢复显示。
- 入口：`顶部及内容广告位（纯推广 / 磁链评论区广告）全面隐藏`、`原生 磁鏈 / 短評 / 相關清單（保留原生功能，Emby 化样式）`（`buildEmbyCSS` 内的广告隐藏规则，小节注释「顶部与内容广告位（纯推广 / 磁链评论区推广横幅 / 官方App下载条）在 Emby 皮肤下全面隐藏，保持整洁」）、`路由变化监听（javdb 局部刷新）`（`observeMutations` 调用点）、`还原：移除所有注入的 Emby 结构，恢复 javdb 原样`（`removeEmbyDOM` 还原）
- 关键标识符：`SKIN_CHROME_SEL`、`hideJavdbAds`、`hideAdContainerEl`、`PROTECT_AD_ANCESTOR_SEL`、`PROTECT_AD_DESCENDANT_SEL`、`.emby-hide-ad`、`adSelectors`、`hasOfficialApp`、`hasDownloadCta`、`hasPromoDesc`、`hasAppLink`、`PROMO_RE`、`hideJavdbAds._lastScan`、`hideJavdbAds._pending`、`hideJavdbAds._pendingRoots`、`hideJavdbAds._fullTextScanDone`、`hideJavdbAds._routeKey`
- 联动：`buildEmbyCSS` 的广告隐藏规则与 `adSelectors` 共用同一组词边界选择器，增删时两边一起改；`PROTECT_AD_ANCESTOR_SEL` 与 `PROTECT_AD_DESCENDANT_SEL` 直接由 `SKIN_CHROME_SEL` 派生（后者定义于 `hideJavdbAds` 之前避免 TDZ）；调用点在 `applySkin`、`restructureGrid`、`restructureDetail`、`bindDetailInteractions`（`movie-tab` 标签点击后 60ms、300ms）、`setupReviewRefresh` 和 `observeMutations`（位于 `allInsideSkinChrome` 与 `hasRelevantPageMutation` 之间，仅传入非皮肤 chrome 的新增元素根）；`removeEmbyDOM` 清除 `.emby-hide-ad`、内联 `display` 并取消定时器和扫描状态；同样含「官方App」字样的主页公告栏由相邻的 `hideJavdbAnnouncement`（`.emby-hide-announce`）处理。
- 设计：`docs/design/native-ui.md`。

#### 安全 DOM 插入

- 职责：把标签栏、全屏面板和推荐横栏插进 JAVDB 原生容器时，把参考节点上溯为直接子节点再插入，失败逐级回退，不让异常中断网格重构和视图切换。
- 入口：`首页视图标签栏（首页 / 手氣不錯 / 收藏夹 / 预览画廊 / TOP250）`、`卡片增强与网格重构 —— 基于 .movie-list > .item > .box 真实结构`、`确保收藏夹面板 + 首页/收藏夹标签栏存在（解耦自 buildChrome 的 guard）`。
- 关键标识符：`safeInsertBefore`、`resolveDirectChildAnchor`、`findTopAnchor`、`buildHomeTabs`、`ensureFavSurface`、`restructureGrid`、`applyHomeRecMode`、`isPanelInternalList`、`isRecommendList`、`HOME_TAB_DEFS`、`getHomeTabDefs`、`populateTabContainer`。
- 联动：`switchTab`、`InfiniteScrollManager` 的 `findMainMovieList`、`html.emby-skin.emby-fav-view` 隐藏规则（CSS 复合 `:not()`）、`removeEmbyDOM`（移除 `.emby-home-tabs` 并重置 `homeTabsBuilt`）。
- 设计：`docs/design/native-ui.md`。

#### 多语言页面解析

- 职责：用覆盖繁中、简中、英文、日文的共享正则和纯函数识别详情页字段、推荐区标题、评分、想看/看过状态和实体页标题，供皮肤渲染、被动采集和筛选入口共用；提供详情页标题翻译。
- 入口：`多语言 DOM 解析统一助手（兼容 繁中 / 简中 / English / 日本語，见 docs/adr 0018）`、`详情页数据提取与构建`、`FAV —— 收藏夹数据模块`（`parseDetail`、`parseListLink`、`detectPageReviewStatus`）。
- 关键标识符：`DETAIL_FIELD_RES`、`getDetailMetaPanelScope`、`queryDetailMetaAll`、`queryDetailMetaOne`、`stripPublicReviewHtmlForFallback`、`parseDetailCore`、`findDetailBlock`、`extractDetailLink`、`detailBlockVal`、`favBlockVal`、`extractDetailData`、`FAV.parseDetail`、`detectDetailUiLocale`、`getDetailUiText`、`parseOfficialTagsFromDoc`、`normalizeTagHrefKey`、`inferLibraryLocale`、`resolveLibraryTargetLocale`、`buildLibraryCanonicalIndex`、`matchTagSelectionWithCanon`、`matchEntitySelectionWithCanon`、`parseJavdbRatingText`、`ratingHasScore`、`ratingHasCount`、`detectReviewTitleStatus`、`classifyReviewActionEl`、`detectActiveReviewText`、`REVIEW_ACTIVE_WISHLIST_RE`、`REVIEW_ACTIVE_WATCHED_RE`、`extractMetaLinks`、`DETAIL_ALSO_STARRED_RE`、`DETAIL_YOU_MIGHT_LIKE_RE`、`extractSection`、`hideSection`、`ENTITY_NAME_NOISE`、`ENTITY_DIM_LABELS`、`ENTITY_DIM_PREFIX_RE`、`extractMakerNames`、`translateText`、`syncDetailTranslation`。
- 设计：`docs/design/native-ui.md`（插入、右侧取景与筛选模型）。
- 联动：被动采集（`runPassiveCollect`、`diffDetail`、`fillDetailFromPage`）、`updateRelatedSections` 与 `buildRow` 的 `data-related`、`ensureDetailFilterBtn` 与 `FAVUI.filterByDetail`、登录态 `getJavdbLoginState`、账户菜单 `buildAccountMenuHtml` / `inferAcctIcon`、`extractReviewButtons`、元数据 `@connect` 声明。
- 决策：[ADR-0018](../adr/0018-union-regex-multilingual-parsing.md)。
- 外部服务：标题翻译主用随 JHS-Pro 保留的 `translate-pa.googleapis.com` 公开客户端接口（仅发影片标题文本、不含 Cookie/凭据，存在限流或失效风险），返回空值或抛错时降级到 `translate.googleapis.com/translate_a/single?client=gtx` 并拼接全部分段文本。

### 五、界面与布局

#### 视觉风格与液态玻璃

- 职责：在 `<html>` 上切换经典、毛玻璃、液态玻璃三套视觉风格，非 Chromium 内核选择液态玻璃时自动回退毛玻璃，Chromium 下为目标元素生成位移图并挂上 SVG 折射滤镜。
- 入口：`液态玻璃真折射层 2.0（深度参考 childrentime/liquid-glass 与 iOS 设计系统）`、`风格栈定义`、`设置面板与悬浮窗风格适配：毛玻璃状态 (emby-style-glass)`、`设置面板与悬浮窗风格适配：液态玻璃状态 (emby-style-liquid)`、`液态玻璃 · V0 式透明凸透镜按钮（7.108）`、`播放站点 LOGO 色彩实时提取与自适应渲染引擎 (动态 Canvas 采样 + GM 跨域穿透 + 本地持久化缓存)`
- 关键标识符：`supportsLiquidGlassRefraction`、`applyStyleTheme`、`LiquidGlass`、`TARGETS`、`LiquidGlass.ensureApplied`、`LiquidGlass.clear`、`buildMap`、`updateScale`、`LiquidGlass.setAmp`、`onScrollInvalidate`、`#efav-style-morph`、`sampleDominantRgbFromCanvas`
- 存储：`SET_KEYS.style`（取值 `emby` / `glass` / `liquid`；旧版存于字面键 `undefined`，由 `init` 在新键为空时迁移）、`SET_KEYS.liquidAmp`（0~100 的百分比字符串）
- 联动：`applySettings`（每次都调用 `applyStyleTheme`）；`injectToggle` 的右键循环切换与 `syncSettingsControls`；`removeEmbyDOM` 调用 `LiquidGlass.clear` 并移除 `emby-style-glass`、`emby-style-liquid`；动态创建折射组件的模块各自调用 `LiquidGlass.ensureApplied`（`arrangeHero`、播放菜单、首页标签栏、抽屉、TOP250、LTX 横轨、`HdTrailerService`、`DetailVideoPreview`、`WhatslinkVerifier`、`ModalView`、`showNoteTip` 等）；新增界面要在 CSS 区补 `html.emby-skin.emby-style-*` 两套样式。
- 设计：[liquid-glass.md](../design/liquid-glass.md)（几何、参数、样式写入点、嵌套归属和资源生命周期）。
- 决策：[ADR-0003](../adr/0003-liquid-glass-svg-displacement.md)。

#### 布局引擎与原生网格恢复

- 职责：在标准网格、瀑布流、动态聚焦三种列表布局之间切换，瀑布流下由 JS 按最短列给卡片绝对定位，切走布局或关闭皮肤时还原原生 CSS Grid。
- 入口：`瀑布流引擎（Pinterest 式，横向顺序）`、`卡片增强与网格重构 —— 基于 .movie-list > .item > .box 真实结构`、`瀑布流模式`、`动态聚焦模式`、`首页 / 手氣不錯 / 收藏夹 切换（顶层函数，供 buildChrome 与 FAVUI.filterByDetail 跨闭包调用）`
- 关键标识符：`WaterfallEngine`、`applyLayout`、`ensureLayoutClasses`、`restructureGrid`、`WaterfallEngine.unregisterTree`、`WaterfallEngine.clearInline`、`WaterfallEngine.refresh`、`WaterfallEngine.layoutNow`、`bindActorStackBadges`、`isRecommendList`、`isPanelInternalList`、`switchTab`
- 存储：`SET_KEYS.layout`（`grid` / `masonry` / `dynamic-focus`）、`SET_KEYS.expandCoact`、`SET_KEYS.coverSize`（经 `--mz-col-w` 决定瀑布流列宽基准）
- 联动：`removeEmbyDOM` 的引擎卸载与布局类移除；`FAVUI.buildCard` 生成的共演折叠徽章；会改变卡片显隐的 LTX 筛选（`jhs-ltx-only`）；`InfiniteScrollManager` 追加卡片后的 `refresh`；收藏夹、清单浏览、画廊（`FAVUI.renderGallery`、`.efav-gc-all`）在清空容器前调用 `WaterfallEngine.unregisterTree`；动态聚焦的 `attachDynamicFocusToAll`。
- 决策：[ADR-0013](../adr/0013-js-masonry-absolute-positioning.md)。
- 设计：[card-layout.md](../design/card-layout.md)（断点公式、真实测量与 refresh 判定）。

#### 卡牌倾斜

- 职责：给影片卡片加跟随光标的 3D 倾斜和高光层，并作为悬停大图与快捷标记的入口；紧凑条小封面有一套按 2 倍放大换算坐标的独立实现。
- 入口：`STEAM 风格卡牌 3D 倾斜 + 高光`（JS）、`海报卡片网格 —— 真实 Emby cardBox 行为`、`STEAM 风格卡牌高光层（替代 Emby 文字/播放浮层）`（CSS）。
- 关键标识符：`attachCard3D`、`TILT_MAX`、`attachCard3DToAll`、`attachCompactPoster3D`、`HOVER_SCALE`、`enhanceCardItem`、`.emby-card-shine`、`.ecb-shine`、`isCoverTarget`、`dfHoverStart`、`attachCoverStatusAndPreview`。
- 联动：`buildRow` 与荣誉卡（传 `noPreview`）、`FAVUI` 的 `buildCard`、`Top250ViewManager` 与 `LuckyViewManager` 的卡片渲染、动态聚焦（`attachDynamicFocusToAll`）、`SKIN_CHROME_SEL`、`removeEmbyDOM`（只清理推荐区补类链接的 `dataset.tilt`）。
- 设计：[card-layout.md](../design/card-layout.md)（卡片与小封面的坐标系、命中区和监听归属）。

#### 动态聚焦与悬停大图

- 职责：动态聚焦布局的无间距竖版宫格与悬停放大，以及三种布局共用的悬停大图气泡（延迟弹出、跟随光标定位、信息栏、全局巡检收起）。
- 入口：`未裁切大封面气泡预览（全局，7.114 起从动态聚焦解耦）`（JS）、`动态聚焦模式`（CSS，含 `#emby-df-scrim` / `#emby-df-preview` 样式）。
- 关键标识符：`dfHoverStart`、`dfPopupShow`、`dfPopupHide`、`dfPopup`、`_onDfMouseMove`、`dfBindMouse`、`dfUnbindGlobalListeners`、`ensureDfPreview`、`dfPopupReposition`、`dfPopupSize`、`attachDynamicFocus`、`ensureDynamicFocusGrid`、`updateDynamicFocusGrid`、`dfPreviewOn`、`dfPreviewDelayMs`、`suppressCardTitles`、`FavCardBadgeManager`、`buildFavListIndex`、`buildRibbonSvg`、`.emby-fav-ribbon`、`.emby-in-list`、`.dfp-inlist`。
- 存储：`SET_KEYS.dfPreview`（插件管理注册为 `dfPreview`）、`SET_KEYS.dfPreviewDelay`、`SET_KEYS.dfPreviewSize`、`SET_KEYS.layout`、`SET_KEYS.coverSize`（驱动 `--df-col-w`）、插件开关 `javdb_plugin_favCardBadge`（默认开启）。
- 联动：`applyLayout` 与 `ensureLayoutClasses`、`attachCard3D`（悬停入口）、悬停短视频预览（`startDfVideoPreview`、`stopDfVideoPreview`、`SET_KEYS.dfVideoPreview`）、`JavdbAppCoverService.upgradePopupImg`、`switchTab`、`SKIN_CHROME_SEL`、`SKIN_INJECTED_CHILD_SEL`（`.emby-fav-ribbon`）、`attachCoverStatusAndPreview`（标记 `.has-csb` 以悬停避让缎带书签）、`enhanceCardItem` / `LtxViewManager` / `Top250ViewManager` / `buildRow`（调用 `FavCardBadgeManager.applyToItem` / `applyToContainer`）、`removeEmbyDOM`（调用 `dfUnbindGlobalListeners()` 与 `FavCardBadgeManager.teardown()`）。
- 设计：[native-ui.md](../design/native-ui.md)（悬停大图与巡检）；[card-layout.md](../design/card-layout.md)（聚焦坐标与 transform 分工）。

#### 封面模式

- 职责：按 `SET_KEYS.coverMode` 把详情页 hero 排成裁切、全封面、融合、混合四种形态，并管理融合模式的滚动折叠和全封面模式的固定紧凑条。
- 入口：`封面框架大小（设置面板可调）`、`封面展现方式：裁切 / 全封面 / 融合`、`融合模式（cover-fusion）：原版纯正大图 + 标题触顶平滑切换两栏裁切海报`、`全封面模式紧凑条：大图 → 小裁切图 + 固定紧凑条`、`混合模式（Hybrid）：参考 Letterboxd 三栏布局`（以上为 CSS 区）；`融合模式（含阈值防毒与绝对顶部守卫）：原版纯正大图 + 标题触顶平滑切换两栏裁切海报`、`全封面模式：大图 → 小裁切图 + 固定紧凑条`（JS 区，`//` 注释）。
- 关键标识符：`applySettings`、`arrangeHero`、`fusionOnScroll`、`measureFusionMetrics`、`getFusionThreshold`、`setupFusionScroll`、`detachFusionScroll`、`fusionCachedTitleTop`、`ensureCompactBar`、`compactBarOnScroll`、`setupFullCoverBar`、`detachFullCoverBar`、`attachCompactPoster3D`、`getDetailCoverWForMode`、`buildDetailRoot`。
- 存储：`SET_KEYS.coverMode`、`SET_KEYS.detailCoverWCrop`、`SET_KEYS.detailCoverWFusion`、`SET_KEYS.detailCoverWHybrid`、`SET_KEYS.detailCoverWFull`、`SET_KEYS.detailCoverW`（旧全局值，写入时同步）。
- 联动：`removeEmbyDOM`（调用两个 detach 并移除 `cover-*` 类）、`removeDetailDom`、`SKIN_CHROME_SEL`（`#emby-compact-bar`）、无水印封面的 `syncDetailHeroMirrors`、卡牌倾斜（紧凑条小封面）、快捷设置 `#qs-cover-mode` 与完整设置 `#full-cover-mode`。
- 设计：[native-ui.md](../design/native-ui.md)（右侧取景）；[card-layout.md](../design/card-layout.md)（融合缓存、紧凑条和详情页所有权）。


#### 筛选浮窗

- 职责：收藏夹、预览画廊、TOP250 共用的多维筛选弹窗，按 `galleryMode` 绑定数据域，窗内改动写草稿，按状态开关和共演选择实时重算维度候选与计数。
- 入口：`FAVUI —— 收藏夹界面模块` 下的 `筛选浮窗（galleryMode=true 为画廊模式：候选来自画廊已有作品，元数据与收藏库 join）`、`筛选与排序`、`状态持久化（从详情页返回不丢筛选/排序/滚动）`（`/* ---------- */` 子节）。
- 关键标识符：`openFilterModal`、`modalVids`、`matchesCustomMetaScope`、`hasValidCustomMeta`、`isHiddenByLists`、`loadHiddenLists`、`saveHiddenLists`、`getActiveHiddenListIds`、`refreshScopeMenu`、`refreshModalDims`、`computeDimOpts`、`tallyNotedEntities`、`strictIntersectVids`、`onStrictDimChange`、`refreshDimVidSource`、`applyAndRender`、`matchGalleryFilter`、`galleryFilter`、`filterByDetail`、`normActorName`、`stripActorUncensoredSuffix`、`parseActorPageMeta`、`parseEntityCollectWriteUrl`、`workHasNote`、`extractVideoCodePrefix`、`normalizeFilterPresetsStore`、`mergeFilterPresetsStores`、`hasSavableFilterPreset`、`buildAutoPresetName`、`summarizeFilterPreset`、`openSavePresetModal`、`applyFilterPreset`、`refreshPresetsUI`、`#efav-presets-btn`、`#efav-preset-mask`、`openFollowingPanel`、`refreshFollowingBtn`、`#efav-following-btn`、`#efav-following-mask`、`codePrefixes`、`onlyFavEntities`、`pinFavEntities`。
- 存储：`SET_KEYS.filterCollapsed`、`SET_KEYS.favHiddenLists`、`SET_KEYS.followActorView`、`SET_KEYS.followActorPosterCols`、`SET_KEYS.followActorDetailCols`（localStorage，随备份导入导出），sessionStorage 键 `javdbEmbyFavState`（`STATE_KEY`，含 `activePresetId`），IndexedDB `actorGenders` 仓库（经 `FAV.dbAllActorGenders`）、`meta.fav_filter_presets`、`meta.actor_links`、`meta.fav_entities_v1`、`meta.maker_custom_logos_v1` 与 `meta.maker_logo_cache_v1`（可重建，不导出）。
- 联动：`Top250ViewManager` 的 `getFilter` / `setFilter` / `resetFilter` / `renderMoviesList`、`renderGallery`、`ensureDetailFilterBtn` 与实体名解析、`ActorLinkManager`、`FavoriteEntityManager`、`MakerLogoService`、`detectDetailUiLocale` / `getDetailUiText`、`applyCardDisplaySize`（快捷设置 `#qs-card-size` 与完整设置 `#full-card-size`）、`sanitizeSearchInputs`（新增 `#emby-actor-link-search`、`#efav-follow-search`）、`GfriendsAvatarService.getAvatarUrl`、`ActressService.getActressData`、`LiquidGlass.TARGETS`（`.efav-presets-menu`）、`SKIN_CHROME_SEL` 与 `removeEmbyDOM`（`#efav-preset-mask`、`#emby-actor-link-mask`、`#efav-following-mask`、`#efav-maker-logo-mask`）、`importJSON`（预读并合并 `meta.fav_filter_presets`、`meta.actor_links`、`meta.fav_entities_v1`、`meta.maker_custom_logos_v1`）。
- 外部服务：`www.wikidata.org`、`upload.wikimedia.org`、`commons.wikimedia.org`、`www.google.com`（Favicon）、`icons.duckduckgo.com`（Favicon）。
- 设计：`docs/design/native-ui.md`。


#### 每周推荐与手气不错

- 职责：把首页「每周推荐」改造成可横栏、胶囊、隐藏三种模式的推荐条并与主新片网格解耦；在首页面板内原位抽取 `/lucky` 随机影片；用 `emby-fav-view` 隐藏原生节点，隔离全屏视图图层。
- 入口：`主页「每周推荐」改造与状态持久化`（JS）、`主页「每周推荐」改造`（CSS）、`手气不错全屏发现视图管理器 (LuckyViewManager)`、`首页 / 手氣不錯 / 收藏夹 切换（顶层函数，供 buildChrome 与 FAVUI.filterByDetail 跨闭包调用）`、`收藏夹、TOP250 与手氣不錯数据功能`（CSS）。
- 关键标识符：`applyHomeRecMode`、`getHomeRecMode`、`extractRecommendMeta`、`onHomeRecModeChange`、`isRecommendList`、`isPanelInternalList`、`LuckyViewManager`、`isLuckyTabEnabled`、`onLuckyTabChange`、`refreshHomeTabsAndTopNav`、`isLuckyPage`、`InfiniteScrollManager`、`switchTab`、`html.emby-skin.emby-fav-view`。
- 存储：`SET_KEYS.homeRecMode`、`SET_KEYS.homeRecCollapsed`、`SET_KEYS.luckyTab`、`REC_SEEN_COOKIE_KEY`（不在 `SET_KEYS` 中，`resetAllSettings` 清除）、`HOME_TAB_KEY`。
- 联动：`restructureGrid`、`enhanceCardItem`（推荐卡补 `.box`）、`applyLayout` / `ensureLayoutClasses`、`buildHomeTabs` / `findTopAnchor`、`removeEmbyDOM`、`SKIN_CHROME_SEL`（`#emby-rec-bar`、`#emby-lucky-panel`）、`hideJavdbAds` 的保护选择器、LTX 首页横轨、快捷设置 `#qs-home-rec-mode` / `#qs-lucky-tab` 与完整设置 `#full-home-rec-mode` / `#full-lucky-tab`。
- 决策：[ADR-0042](../adr/0042-fav-view-hides-native-layers.md)。
- 设计：`docs/design/native-ui.md`。

### 六、预览、媒体与外部站点

#### 演员头像与实体悬浮卡

- 职责：按演员名匹配 Gfriends 高清头像并在加载失败时逐级回退到官方头像和首字徽章，详情页悬停演员 chip 时显示带维基百科资料（年龄、身高、三围、现役/引退）的实体悬浮卡。
- 入口：`演员头像高清替换服务 (Gfriends Avatar Service)`、`女优信息与现役/退役检测服务 (ja/zh 维基百科直连 + MediaWiki 重定向/跨语言别名桥接 + 7天缓存)`、`全局图片容错捕获委托 (setupImgFallbackDelegation)`、`详情页实体备注小气泡：悬停演员头像/片商/系列名，有备注则以气泡显示，移出即隐`、`女优与实体一体化精美悬浮卡片（生平体检 + 现役退役 + 个人备注 + 穿透收藏）`（CSS 区）。
- 关键标识符：`ActorAvatarPrefManager`、`actor_avatar_prefs_v1`、`GfriendsAvatarService`、`getAvatarUrl`、`getAvatarCandidates`、`foldGfriendsKey`、`gfriendsPathQuality`、`gfriendsSquareQuality`、`gfriendsCandidateSortScore`、`pickGfriendsVariantForShape`、`pickPreferredWikiName`、`refreshAllAvatarsUI`、`handleImgFallback`、`formatCssBgUrl`、`getActorFallbackMeta`、`getAvatarFallbackEl`、`data-gfriends-actress`、`data-actor-slug`、`data-avatar-shape`、`data-official-avatar`、`data-gf-failed`、`ActressService`、`getAliases`、`lookupWiki`、`getActressData`、`_getWikiBodyText`、`_isActressWikiBody`、`_searchWikiTitles`、`_isWikiTitleCandidateMatch`、`showNoteTip`、`buildActorChipHtml`、`openActorSearchPopover`。
- 存储：IndexedDB `meta` 仓库的 `META_KEY` 记录（`gfriends_actor_index_v5`，`{ time, folders, map, squareMap, multiMap }`，兼容旧版 `v4`/`v3` 降级兜底，不随备份导出）与用户自选写真偏好 `actor_avatar_prefs_v1`（随备份按 `updatedAt` 合并导入）；`localStorage` 的 `jhs_gfriends_last_fail_at`（15 分钟 CDN 失败冷却）、`jhs_actress_info_v3`（资料缓存，仅明确缺失时写 `_miss` 负缓存，请求异常时保留已过期正面缓存）、`jhs_actress_aliases_v1`（通过标题规范化与正文关键词校验后写入的别名组）；插件开关 `javdb_plugin_` + `gfriendsAvatar` / `actressInfo`（经 `isPluginEnabled` 读取）。
- 联动：`FavoriteActressManager.isFavorite` 共用 `getAliases` 别名表；头像渲染点有收藏夹卡片 `buildCard`（含共演折叠徽章）、详情页 `buildActorChipHtml`、筛选弹窗 `openFilterModal` 的演员维度（`efav-opt-av`）、元数据纠错 `openActorSearchPopover`，改头像属性或回退规则时要逐个核对；`handleImgFallback` 的其他分支属于整体图片降级规则（通过 `getAvatarFallbackEl` 仅显示受控首字徽章类，终态隐藏时一并清空父容器 `.ava` / `.efav-actor-ava-wrap` 背景图）；`setPluginEnabled` 在切换 `gfriendsAvatar` 时调用 `refreshAllAvatarsUI`。
- 决策：[ADR-0004](../adr/0004-actress-profiles-via-wikipedia-api.md)。
- 外部服务：`testingcf.jsdelivr.net`、`raw.githubusercontent.com`、`cdn.jsdelivr.net`、`fastly.jsdelivr.net`、`wikipedia.org`、`*.wikipedia.org`。

#### 图床、相对路径、无水印封面与图片降级

- 职责：收藏库的图片字段只存相对路径，渲染时拼上页面探测到的图床域名；把网页封面替换为官方 App 加密图床的无水印原图；用一个全局捕获监听统一处理图片加载失败的降级。
- 入口：`FAV —— 收藏夹数据模块`（模块内行注释 `图片图床域名抽象（防 JAVDB 换图床导致封面失效）`）、`JAVDB 官方客户端加密图床无水印封面服务 (JavdbAppCoverService)`、`全局图片容错捕获委托 (setupImgFallbackDelegation)`。
- 关键标识符：`FAV.stripHost`、`FAV.resolveImg`、`FAV.normalizeMovieImgPaths`、`FAV.normalizeGalleryImgPaths`、`FAV.ensureImgHost`、`FAV.detectImgHost`、`FAV.dbDeleteMeta`、`imgHostDetected`、`JavdbAppCoverService`、`toAppCoverUrl`、`isCompleteImage`、`applyBlobToImg`、`restoreAll`、`ensureCompactBar`、`dfPopupShow`、`dfPopupHide`、`handleImgFallback`、`resetImgFallbackState`、`normalizeFallbackImgUrl`、`IMG_FB_MAX_TRIES`、`updateImgServer`。
- 存储：IndexedDB `javdb_emby_fav` 的 `movies`（`coverThumb`、`coverLarge`、`actors[].avatar`、`customMeta.actors.added[].avatar`）、`gallery`（`coverUrl`、`previewUrl`）、`meta` 的 `lastImgHost`；插件开关 `javdbAppCover`（`isPluginEnabled` / `setPluginEnabled`）。
- 联动：写入收藏库图片字段的代码（`parseListPage`、`FAV.parseDetail`、`syncTop250Details`、`importJSON`、`updateCoverReviewStatus`、`searchJavdbActors`、`openActorSearchPopover`）都要经 `FAV.stripHost`；从页面 DOM 读封面地址的代码（`detectImgHost`、`FAV.parseDetail`、`parseItemsFromDoc`、`curCoverRel`、`dfPopupShow`、`buildDetailRoot`、`ensureCompactBar` 第 4 参数 `coverOrigUrl`）要先读非 `blob:` 的 `data-javdb-app-cover-orig`；详情页 `#emby-detail-bg` 与 `#emby-compact-bar` 海报由 `syncDetailHeroMirrors` 同步；动态聚焦大图由 `upgradePopupImg` 单独升级，切卡时 `dfPopupShow` / `dfPopupHide` 重置陈旧 `dfExpectedCover` 与原图属性；`HdTrailerService` 打开和关闭时分别调用 `pause()`、`resume()`；`removeEmbyDOM` 在 `isActive()` 为真（非首次安装且插件开启）时调用 `sync()` 保持原生封面无水印，否则（或停用 `javdbAppCover` 插件开关时）调用 `stop()` 并在吊销 blob 前还原 `#emby-compact-bar .ecb-poster img` 与 `#emby-df-preview img`；模板里的降级标记 `data-large`、`data-official-avatar`、`data-gfriends-actress`、`data-img-fb-hide` 与受控后继徽章；重设头像地址的 `refreshAllAvatarsUI`。
- 决策：[ADR-0023](../adr/0023-relative-image-paths.md)。
- 外部服务：`tp.spfcas.com`、`c0.jdbstatic.com`。

#### 剧照嗅探

- 职责：用户点击卡片或详情页的嗅探按钮时，按站点配置顺序到 JavFree、JavStore、BlogJav、ProjectJav、自定义源和 JAVDB 自身查找该番号的剧照，缓存成功结果（确认无剧照时短期 L1 记忆），并在画廊弹窗里展示、切换来源与手动清缓存重新嗅探。
- 入口：`预览图嗅探与抓取站点服务 (javfree, javstore, blogjav, projectjav, local, 自定义)`、`状态快捷标记与预览图系统 (Quick Status & Preview Modal)`；另有两处单行注释：设置列表 `渲染预览图抓取站点配置列表（支持拖拽排序与自定义添加/删除）`、弹窗样式 `预览大图画廊模态框 (支持缩放平移与工具栏)`。
- 关键标识符：`buildPreviewCodeRegex`、`matchPreviewCode`、`buildPreviewSearchUrl`、`computePreviewSiteBudget`、`collectJavdbPreviewGallery`、`PreviewSys`、`PreviewSys.fetch`、`PreviewSys.fetchFromSite`、`PreviewSys.invalidateCache`、`PreviewSys.clearNegativeCache`、`PreviewSys.clearSiteCache`、`NO_DATA_TTL_MS`、`_fetchBySiteConfig`、`getPreviewSiteConfigs`、`DEFAULT_PREVIEW_SITES`、`savePreviewSiteConfigs`、`ModalView`、`ModalView._sessionSeq`、`ModalView._unbindWindowListeners`、`.pm-btn-refresh`、`attachCoverStatusAndPreview`、`syncQuickStatusPreviewUI`、`.emby-preview-sniff-btn`、`renderFullPreviewSiteList`、`#jdbe-preview-modal`
- 存储：`localStorage` 的 `javdb_preview_sites`（站点顺序、启停、镜像模板和自定义源）；IndexedDB `meta` 仓库里 `jhs_prev_` 前缀的剧照成功缓存（`jhs_prev_` 加番号，或加 `番号:siteId`）；L1 `PreviewSys.cache` 的 60 秒短期无图记录（不写 IndexedDB）；插件开关 `quickStatusPreview`（存为 `javdb_plugin_quickStatusPreview`）。
- 联动：搜索页、文章页等抓取请求经 `gmHttp` 与网络调度层，按总时限与剩余站点切分独立 `AbortController` 预算；详情页按钮 `.emby-preview-sniff-btn` 在 `buildDetailRoot` 里作为独立主动入口创建，取番号用 `currentPageCode`（忽略大小写），不受 `quickStatusPreview` 关闭影响并复用预览站点配置；卡片按钮挂在快捷标记容器 `.cover-status-buttons` 里，由 `PLUGIN_REGISTRY` 的 `quickStatusPreview` 和 `setPluginEnabled` 控制；关闭清理在 `syncQuickStatusPreviewUI`、`checkRouteChange` 与 `removeEmbyDOM` 统一调用 `ModalView.close()`，`#jdbe-preview-modal` 登记在 `SKIN_CHROME_SEL`；配置随 `collectAllConfig` / `restoreAllConfig` 的 `previewSites` 备份和恢复（恢复时经 `sanitizeSiteConfigs` 做结构校验），`jhs_prev_` 剧照缓存不进入 `getBackupDataObject` 导出且导入时兼容忽略，读到过期行或空闲时经 `pruneExpiredDbCache` 清理；设置中心「外部网站」页对 `local` 锁定只读模板并对内置第三方与自定义模板校验 `{code}`，保存或变更后清理负/站点缓存；`#full-toggle-preview-sites` 与「插件管理」是同一个开关；样式在 `buildEmbyCSS`（`.jdbe-modal-v2`、`.pm-site-btn`、`.pm-btn-refresh`、`.csb-preview-icon-container`，含经典/毛玻璃/液态玻璃三套适配）。
- 决策：[ADR-0022](../adr/0022-preview-sniff-on-click-only.md)。
- 外部服务：`javfree.me`、`javstore.net`、`blogjav.net`、`projectjav.com`；内置第三方源与自定义源支持用户配置的 `http(s)` 域名模板。

#### 短视频预览

- 职责：悬停大图弹出后光标继续停留时，在气泡里静音循环播放影片的预览片段；详情页预览栏的视频按钮复用同一套在途合流、分层缓存与取流，在小弹窗里播放同一片段。
- 入口：`封面大图短视频预览控制器（123AV 与 MissAV/d.surrit.com 两源同时请求，先成功者使用）`、`详情页预览视频悬停播放控制器 (Detail Video Preview)`
- 关键标识符：`getPreviewVideoBlobUrl`、`dfVideoCache`、`dfVideoInFlight`、`DF_VIDEO_SOFT_MISS_TTL`、`makeVideoFetchErr`、`classifyVideoHttpStatus`、`startDfVideoPreview`、`stopDfVideoPreview`、`DetailVideoPreview`、`DetailVideoPreview.destroy`、`fetchPreviewBlob`、`fetchMissAvBlob`、`fetch123AvBlob`、`trimVideoCache`、`tryPlayDirectSource`、`dfVideoToken`、`dfVideoPreviewOn`、`dfVideoDelayMs`
- 存储：`SET_KEYS.dfVideoPreview`、`SET_KEYS.dfVideoDelay`；`dfVideoCache` 与 `dfVideoInFlight` 只在页面内存中，不落盘。
- 联动：悬停大图（`dfPopupShow` 末尾调用 `startDfVideoPreview`，`dfPopupHide` 先调用 `stopDfVideoPreview`，`ensureDfPreview` 生成 `.dfp-media-wrap` 与 `.dfp-video`）；设置控件 `#qs-dfvideopreview`、`#qs-plugin-dfPreview`、`#full-dfvideopreview`、`#full-dfvideodelay`、`#pl-toggle-dfPreview` 的回调与 `syncSettingsControls`；详情页预览栏 `.emby-preview-video-btn` 的 `DetailVideoPreview.bindBtn` 与 `restorePreviewNode`；`SKIN_CHROME_SEL`、`removeEmbyDOM` 与 `checkRouteChange`（离开详情页时调用 `DetailVideoPreview.destroy` 停止播放、解绑监听并移除弹窗）；网络调度层对 `GM_xmlhttpRequest` 的在途合并；元数据 `@connect d.surrit.com`、`@connect icdn.123av.me`。
- 决策：[ADR-0028](../adr/0028-short-preview-fetch-as-blob.md)。
- 设计：`docs/design/media-sources.md`。
- 外部服务：`d.surrit.com`、`icdn.123av.me`。

#### 高清预告片与 javspyl

- 职责：在皮肤详情布局的预览栏提供高清预告片按钮，聚合 JAVDB 原生预告（含登录态打开时按需解析的懒加载 `preview_url`）、无码厂商直链和 DMM 线路，在弹窗里选线播放与下载（支持 fMP4 `#EXT-X-MAP` 与 AES-128 Web Crypto 解密），直连线路都不可用时嵌入 javspyl 页面并展示直连失效诊断横幅。
- 入口：`融合版多源高清预告片解析引擎 + 跨域 HLS 播放器 (HdTrailerService)`
- 关键标识符：`HdTrailerService`、`HdTrailerService.open`、`doResolve`、`isDmmEligibleCode`、`TrailerDiag`、`getDiagInfo`、`renderDiagHtml`、`#jhsTrDiagBar`、`updateDiagBanner`、`inferDmmHitsFromCode`、`extractDmmTrailerLinks`、`searchDmmContentIds`、`DEFAULT_DMM_API_ID`、`DEFAULT_DMM_AFFILIATE_ID`、`dmmContentIdMatches`、`buildStudioDirectSources`、`getOfficialJavdbTrailerUrl`、`getOfficialJavdbTrailerInfo`、`validateLazyOfficialEndpoint`、`parseLazyOfficialResponse`、`fetchLazyOfficialTrailerUrl`、`isDmmMediaUrl`、`probeUrl`、`probedUrls`、`loadHlsClass`、`createGmHlsLoaderClass`、`parseHlsMediaPlaylist`、`downloadRouteMedia`、`javspylPageUrl`
- 存储：GM 存储键 `jhs_hd_tr_quality`、`jhs_hd_tr_autoplay`、`jhs_hd_tr_wide`、`jhs_hd_tr_vol` 及选填自定义 DMM 凭据 `javdb_dmm_api_id`、`javdb_dmm_affiliate_id`（`SECRET_CREDENTIAL_KEYS`）；`sessionStorage` 键 `jhs_hd_tr_pos_` 加归一化番号；插件键 `javdb_plugin_hdTrailer`；内存缓存 `resolveCache`（按 `official`/`direct`/`dmm` 分来源桶缓存 10 分钟）。
- 联动：`buildDetailRoot` 渲染 `.emby-preview-trailer-btn` 并绑定悬停预取与点击；`setPluginEnabled` 的 `hdTrailer` 分支；`checkRouteChange` 与 `removeEmbyDOM` 调用 `HdTrailerService.close`；`SKIN_CHROME_SEL`；`LiquidGlass.TARGETS`（`.emby-hd-trailer-card`）与 `buildEmbyCSS`（含 `.emby-hd-trailer-card`、`.emby-hd-trailer-diag-bar` 在经典/毛玻璃/液态玻璃三套风格及 `.has-diag-bar`、`.is-embed-focus` 下的样式规则）；`JavdbAppCoverService.pause` / `resume`；`DetailVideoPreview.hide`；设置中心「外部网站」`#panel-sites` 的 `#dmm-api-id`、`#dmm-affiliate-id`、`#btn-dmm-api-save`、`#btn-dmm-api-clear`（并随 `collectAllConfig` / `restoreAllConfig` 脱敏导出/恢复）；元数据里 DMM、无码厂商与 `cdn.jsdelivr.net` 的 `@connect`；`README.md`、「关于与说明」面板的 javspyl 来源说明与设置中心「外部网站」的 DMM 检索来源说明。
- 决策：[ADR-0009](../adr/0009-credentials-in-gm-storage.md)、[ADR-0037](../adr/0037-trailer-hls-via-gm-loader.md)、[ADR-0044](../adr/0044-hlsjs-runtime-from-jsdelivr.md)、[ADR-0045](../adr/0045-javspyl-embed-public-page.md)。
- 设计：`docs/design/media-sources.md`。
- 外部服务：`www.dmm.co.jp`、`api.dmm.com`（ItemList 检索默认回退内置公开客户端 ID，支持「外部网站」选填个人凭据覆盖）、`cc3001.dmm.com`、`cc3001.dmm.co.jp`、`smovie.1pondo.tv`、`smovie.caribbeancom.com`、`smovie.pacopacomama.com`、`smovie.10musume.com`、`www.heyzo.com`、`my.cdn.tokyo-hot.com`、`cdn.jsdelivr.net`、`javspyl.eu.org`。

#### 磁力验车

- 职责：在皮肤开启时为详情页每条磁力行加「在线验证」按钮，点击后查询 Whatslink 公开接口，在弹窗里展示资源名、文件数、总大小和截图，并在网络异常时给出可读错误提示。
- 入口：`Whatslink 在线验车模块 (WhatslinkVerifier)`、`磁力行「在线验证」按钮注入 (injectMagnetVerifyButtons)`、`Whatslink 截图验车弹窗样式`
- 关键标识符：`injectMagnetVerifyButtons`、`WhatslinkVerifier`、`WhatslinkVerifier.query`、`WhatslinkVerifier.showModal`、`WhatslinkVerifier.close`、`.jhs-verify-btn`、`.jhs-whatslink-overlay`、`.jhs-whatslink-modal`、`formatBytes`、`showToast`、`__gmWrapped`
- 存储：同详情页临时状态、插件开关 `javdb_plugin_magnetVerify`（`PLUGIN_REGISTRY` 中的 `magnetVerify`，默认开启）与网络层 `5` 分钟 `__gmMemo`。
- 联动：仅在皮肤开启且 `isPluginEnabled('magnetVerify')` 为真时于 `restructureDetail`、`observeMutations` 的详情页增量重建调用 `injectMagnetVerifyButtons`（统一把异常转换为可读文本后再传给 `showToast`）；`setPluginEnabled` 的 `magnetVerify` 分支在关闭时立即关闭弹窗并移除 `.jhs-verify-btn`，开启时重新注入；按钮插入会经 `hasRelevantPageMutation` 再触发一次增量重建；弹窗与提示样式在 `buildEmbyCSS`；`checkRouteChange` 与 `removeEmbyDOM` 调用 `WhatslinkVerifier.close()`，后者并移除 `.jhs-verify-btn`；同一磁力 5 分钟内的成功响应由网络调度层 `__gmMemo` 复用；元数据 `@connect whatslink.info`。
- 决策：[ADR-0033](../adr/0033-whatslink-query-on-click.md)。
- 外部服务：`whatslink.info`。

#### 预览画廊收藏

- 职责：在皮肤开启时于详情页 Fancybox 灯箱右上角显示「收藏此图」按钮，把当前大图存进本地预览画廊，再点一次取消收藏。
- 入口：`FAVUI —— 收藏夹界面模块`（其中的小节注释「预览画廊：详情页灯箱收藏按钮」）、`FAV —— 收藏夹数据模块`（其中的小节注释「预览画廊：内存收藏真相源」）
- 关键标识符：`initGalleryCollect`、`teardownGalleryCollect`、`closeGalleryLightbox`、`unbindGalleryLbListeners`、`#efav-gallery-collect`、`fancySrc`、`currentGalleryId`、`syncGalleryObserver`、`fbObserver`、`startPoll`、`stopPoll`、`ensureBtnMounted`、`paintSaved`、`curCoverRel`、`FAV.isCollected`、`collectedSet`、`FAV.getGalleryState`、`FAV.ensureGalleryReady`、`FAV.dbPutGallery`、`FAV.dbDeleteGallery`
- 存储：IndexedDB `javdb_emby_fav` 的 `gallery` 仓库（主键 `id`）。
- 联动：`applySkin(true)` 调用 `FAVUI.initGalleryCollect()` 启动监听，`removeEmbyDOM` 调用 `FAVUI.teardownGalleryCollect()` 停止轮询、断开 `fbObserver`、清理监听并移除 `#efav-gallery-collect` 并经 `FAVUI.closeGalleryLightbox()` 关闭画廊灯箱及解绑键鼠监听；`syncFancyboxGuard` 每次回调末尾调用 `window.__embySyncGalleryCollect`（建立与拆除在 `setupFancyboxGuard` / `teardownFancyboxGuard`）；`FAV.stripHost`；无水印封面写入的 `data-javdb-app-cover-orig`；收藏面板画廊灯箱 `#efav-gallery-lb` 共用 `collectedSet`、`getGalleryState` 与 `ensureGalleryReady`，跨标签页变更经 `BroadcastChannel`（`javdb_emby_fav_sync`）派发 `emby-gallery-changed` 实时同步 `#efav-gallery-collect`、`#efav-gallery-lb` 与可见画廊面板；按钮样式 `.efav-gallery-collect`、`.efav-gallery-lb-fav`（含 `.is-loading` / `.is-error` 状态）在 `buildEmbyCSS`。
- 决策：[ADR-0036](../adr/0036-gallery-id-vid-and-stripped-src.md)。
- 设计：`docs/design/media-sources.md`。
