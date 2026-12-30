# 合并导入按字段丰富度整条选基底，再按字段规则回填用户资产

两台设备的快照可能对同一番号各有新写入，而作品记录的 `updatedAt` 只是首次入库时间，不能用来判断新旧。`importJSON` 的合并模式因此先对图像路径规范化并过滤合法 `userScore`，再用 `fieldRichness` 在本地与导入记录之间整条选出基底：普通官方字段与非空 `awards` 存在值各计 1 分，演员、类别非空各加 2 分，`detailComplete` 加 5 分；随后通过 `mergeMovieRecords` 按各自规则回填用户资产与关键元数据：`listIds` 取并集，`customMeta` 与备注按自身 `updatedAt` 取新，`reviewStatus`、`reviewSyncedAt` 与 `reviewId` 按时间戳联动合并（最终有标记时优先保留胜出方或本地 `reviewId`，无标记时清除残留 `reviewId`），`userScore` 仅在最终 `reviewStatus === 'watched'` 且通过 `validUserScore`（严格 1～5 整数）校验时保留（本地有效分优先），本地非空 `customCover` 与旧版 `notes` 字符串优先保留，`awards` 经 `mergeAwardsList` 按榜单名称去重合并、`awardsChecked` 取逻辑或、`listSyncedAt` 取正时间戳较大值、`updatedAt` 取非零时间戳较小值，`meta.fav_actresses` 取并集合并，`meta.fav_filter_presets` 经 `mergeFilterPresetsStores` 按 `id` 合并并保留较新 `updatedAt`（同时间保留本地），`meta.actor_links` 经 `mergeActorLinksStores` 以 Union-Find 对共享 `slug` 的组取传递闭包并保留非空名称/头像，`meta.fav_entities_v1` 经 `mergeFavEntitiesStores` 按类别与 `id` 取并集并保留较丰富元数据（含 `prevSiteCount`、`newDelta`、`deltaAt` 增量字段、演员 `uncensored` 标记与 `collectedAt` 收藏时间戳），`meta.maker_custom_logos_v1` 经 `mergeMakerCustomLogosStores` 按片商 ID 取较新 `updatedAt`（同时间保留本地），`meta.actor_avatar_prefs_v1` 经 `mergeActorAvatarPrefsStores` 按演员键取较新 `updatedAt`（同时间保留本地）。从云端备份恢复只走合并模式，会清空全部仓库的覆盖导入只留给本地文件导入，并需要确认。

## 备选方案

- **整条覆盖**：另一台设备独有的清单归属、个人评分、元数据纠错全部丢失。
- **按记录时间整行替换（LWW）**：`updatedAt` 不反映最后修改时间；即使有准确的修改时间，整行替换也会让一端的任意改动抹掉另一端的用户字段。

## 后果

- 合并模式在写入任何仓库前先预读 `dbAllMovies()`，以及按导入内容预读 `dbAllNotes()`、`meta.fav_actresses`、`meta.fav_filter_presets`、`meta.actor_links`、`meta.fav_entities_v1`、`meta.maker_custom_logos_v1` 与 `meta.actor_avatar_prefs_v1`（可重建的 `meta.maker_logo_cache_v1`、`meta.official_tags_dict_v1`、`meta.gfriends_actor_index_*` 与 `jhs_prev_` 一样不进入备份与导入），任一读取失败立即中止导入，避免读取异常时继续执行造成备注、收藏女优、筛选组合、演员关联、实体关注、自定义片商图标、自选演员写真偏好或收藏覆盖；配置恢复（`restoreAllConfig`）延后至全部 IndexedDB 仓库写入完成后执行，避免导入中断或凭据存储失败导致本机同步配置被提前改写。
- 落败方独有的官方元数据字段（例如只有它有的 `coverLarge`）会丢失，之后可由被动采集或补全信息补回。
- `userScore`、`customCover` 与旧版 `notes` 字符串以本地非空值为准，恢复旧备份不会回滚本机改过的资产；另一台设备上的新评分靠同步从 JAVDB 回填，旧版备注与封面如需强覆盖则需经本地覆盖导入。
- 分批写回不是原子的：某一批失败后，之前的批次已提交、之后的批次不再写入；因为按主键合并，重新导入一次即可补齐。
