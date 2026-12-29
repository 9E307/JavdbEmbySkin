# 合并导入的字段算法与恢复边界

`importJSON` 的合并模式先为同一番号选择一条完整作品记录作基底，再回填受保护字段；它不是逐字段取并集，也不是按记录时间做整行最后写入者获胜。以下只描述当前算法，权重与方向均可随代码评审调整。

## 基底选择

两台设备的快照可能分别补全不同字段，而作品记录的 `updatedAt` 只在没有值时由写入函数补成当前时间，不能判断哪份快照较新。因此 `fieldRichness` 用官方元数据丰富度选基底：标题、日期、两类封面、时长、片商、系列、导演、JAVDB 评分、非空 `awards` 这些字段为真各加 1；演员、类别非空各加 2；`detailComplete` 为真加 5。它是当前启发式权重，不是永久常数。

`fieldRichness(nv) >= fieldRichness(old)` 时导入记录胜出，相等也取导入基底；否则保留本地基底。落败方独有的官方元数据会被舍弃，之后只能由同步、被动采集或补全信息重新取得，不能宣称逐字段保留了全部元数据。

## 同番号字段冲突表

| 字段 | 合并导入的当前方向 | 非空传播与空值边界 |
|---|---|---|
| 官方元数据 | 跟随丰富度基底 | 不与另一基底逐字段合并 |
| `listIds` | 本地与导入取并集 | 任一空数组不删除另一方归属 |
| `customMeta` | 仅一方存在则取该方；双方存在按自身 `updatedAt` 取新，相等取本地 | 一方缺失不删除另一方；没有逐差量字段合并 |
| `reviewStatus` | 与 `reviewSyncedAt` 成对按时间戳比较，较新一方优先；无时间戳差异时取非空 | 导入空值不能撤销本地标记；两方时间相等且均有值时保留本地，两方都为空时置 `null` |
| `reviewSyncedAt` | 跟随上一步获胜标记方的时间戳 | 成对比较，不再与 `reviewStatus` 来源脱节 |
| `reviewId` | `finalReviewStatus` 非空时优先取获胜标记方的非空数字 `reviewId`（回退另一侧）；无最终标记时删除 | 避免高丰富度快照不含 `reviewId` 时丢失本机评价 ID，或残留已取消评价的旧 ID |
| `userScore` | 仅当最终 `reviewStatus === 'watched'` 时保留；先经 `validUserScore` 校验 1～5 整数，本地有效分优先 | 两端都无效、非 1～5 整数或最终标记不是 `'watched'` 时删除字段，防止游离或越界评分扩散 |
| `views` | 两边取最大值，缺省按 0 | 最大值会写回任一基底，包括 0 |
| 旧版 `notes` 字符串 | 本地非空（`trim()` 非空）优先，否则取导入非空值 | 空串不清空本地；避免旧快照覆盖本机保留的旧版备注 |
| `customCover` | 本地非空优先，否则取导入非空值 | 空串不清空本地；避免旧快照覆盖本机设置的自定义封面 |
| `awards` / `awardsChecked` | `awards` 经 `mergeAwardsList` 按榜单名称去重合并，`awardsChecked` 取逻辑或 | 单侧非空不丢失，也不被空数组覆盖 |
| `listSyncedAt` / `updatedAt` | `listSyncedAt` 取双方正时间戳最大值，`updatedAt` 取双方非零时间戳最小值 | 保留较新的清单变更时间与较早的首次入库时间 |
| 其他字段及时间戳 | 跟随基底 | 受保护字段被显式回填，其余字段不做非空联合 |

一次导入中同一番号只定稿第一条；本地有、备份没有的作品记录不进入删除流程。备份里的清单、画廊、演员性别和 `meta` 也是按主键写入，合并模式不会因文件缺少某项而删除本地项，其中 `meta.fav_actresses` 与本地收藏女优集合取并集合并并触发 `FavoriteActressManager.reloadFromDb()`，`meta.fav_filter_presets` 经 `mergeFilterPresetsStores` 按 `id` 取并集且同 `id` 保留 `updatedAt` 较新一方（相等保留本地）并在写回后广播 `preset` 刷新界面，`meta.actor_links` 经 `mergeActorLinksStores` 对共享 `slug` 的关联组执行 Union-Find 传递闭包合并，`meta.fav_entities_v1` 经 `mergeFavEntitiesStores` 按类别与 `id` 取并集保留更丰富名称/头像/站内总数、演员 `uncensored` 标记、`collectedAt` 收藏时间戳与较新增量提醒字段，`meta.maker_custom_logos_v1` 经 `mergeMakerCustomLogosStores` 按片商 ID 取较新 `updatedAt`（相等保留本地）；可重建的 `meta.maker_logo_cache_v1` 与 `jhs_prev_` 一样在导出和导入时均予忽略。

图像字段规范化：`importJSON` 在计算 `fieldRichness` 前先对导入和本地的 `movies`（`normalizeMovieImgPaths`）及 `gallery`（`normalizeGalleryImgPaths`）剥离图床域名、`/rhe951l4q` 前缀与 `/small_covers/` 映射，导出省略 `lastImgHost` 并在导入后通过 `dbDeleteMeta('lastImgHost')` 清除旧图床记录，使跨设备恢复后重新校准图床。

独立 `notes` 表不与旧版字符串共用算法：备份文件内部与合并写入均以 key 经 `updatedAt` 去重比较，合并模式下仅当本地 `updatedAt` 严格较大时保留本地，相等或仅备份存在时写回。合并模式在清空或写入任何仓库前先预读 `dbAllMovies()` 与（必要时）`dbAllNotes()` / `meta.fav_actresses` / `meta.fav_filter_presets` / `meta.actor_links` / `meta.fav_entities_v1`，任一读取失败立即中止整次导入；个性化配置与云同步设置（`restoreAllConfig`，其中 WebDAV 与 Git 的地址和凭据成组写入并在 `secretSet` 失败时回滚）延后到主要仓库全部写回成功之后执行，避免写库中途失败留下数据未还原却改写本机配置的混合状态。

## 三种恢复边界

- 本地文件合并导入：`doImport` 第一轮确认选择合并，`importJSON(obj, false)` 不清空仓库、不删除本地记录。
- 云端备份恢复：WebDAV 与 Git 的“恢复导入”都不传覆盖参数，只能进入上述合并模式；“恢复”在这里始终是合并导入。
- 本地文件覆盖导入：第二个确认框经 `getStoreSummaryText('/')` 明确列出全部六个仓库（清单/影片/预览画廊/演员与作品备注/演员性别表/元数据与缓存），确认后以 `overwrite=true` 清空全部仓库再只写备份内容。

作品记录和各仓库均分批写入，不提供一个跨全部仓库的原子事务；某批失败时，先前批次已经提交。按番号或其他主键重复执行同一合并导入可以补齐未写记录，且不删除本地已有数据，不等于整个导入具有事务回滚能力。

被动采集产生的基底内容存在解析非空前提：`diffDetail` 仅在详情页实际解析出非空 `actors` 或 `categories` 时对比改名与列表增删（与 `fillDetailFromPage` 非空覆盖契约一致）；若页面实际解析为空或字段漏识别，仍跳过比对以免 DOM 异常或改版导致循环刷新并误覆盖既有官方元数据。

规范见 [ADR-0025](../adr/0025-merge-richness-base-protected-fields.md) 与 [CODING_STANDARDS](../../CODING_STANDARDS.md) 的 `MERGE-NO-DELETE`、`MERGE-PROTECTED-FIELDS`、`MERGE-LISTIDS-UNION`、`MERGE-META-NOTES-TS`、`MERGE-VIEWS-MAX`、`IMPORT-OVERWRITE-ALL-STORES`、`SCORE-IMPORT-LOCAL-WINS`；浏览器验证见 [browser-checks](../agents/browser-checks.md) 的“云端备份与合并导入”。
