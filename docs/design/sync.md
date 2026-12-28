# 同步的完整性与提交边界

本文说明当前代码如何把 JAVDB 线上数据变成收藏库写入。核心区分是“观察到了作品”与“已经完整观察某个范围”：前者可以增量合并，只有后者才能在同一范围内推断缺席并收敛。

## 外部事实与覆盖范围

- 非私人清单先探测公开 `/lists/{id}`。当前 `runSync` 认为它的跨页顺序更稳定；`/users/list_detail` 遇到并列排序时可能跨页重复，去重后少于索引计数，不能据此删除未出现作品。该偏好不是无条件信任：只有 `isSameListFinalUrl` 以边界正则确认最终路径仍属于该清单，且第一页解析出卡片或索引数量未知，才采用公开页。
- 私人清单访问 `/lists/{id}` 可能被重定向到带卡片且 HTTP 200 的首页；HTTP 成功和 `parseListPage` 有卡片都不能单独证明来源正确，回退入口仍是 `/users/list_detail`。同样地，`fetchReviewVideos` 在每页解析前经 `isSameReviewFinalUrl` 核对 `_finalUrl` 匹配预期标记页路径与 `star` 参数。
- 普通看过列表只覆盖“看过”集合，卡片不提供完整的个人评分覆盖。作品没有出现在普通看过列表中，与它没有评分是不同命题；`?star=1..5` 五个分桶都完整后，看过作品未进入任何分桶且记录 `reviewSyncedAt` 不晚于本轮开始，才可作为清除旧分的依据。
- `runSync` 省略或传入空 `selectedIds` 时覆盖索引中的全部清单；传入选中 id 时只仲裁与选中清单有交集的作品记录，未选清单归属原样保留。清单索引仍整体读取，未选清单的计数和时间沿用本地值。
- `syncReviewStatus` 分开取得想看、看过普通列表和五个评分分桶。普通列表的完整性控制标记清理，五个分桶的完整性控制缺席评分清理，两者不是一个“同步成功”标志。
- `runPassiveCollect` 只观察当前详情页的一部已入库作品，不发额外请求，也不枚举账号；标记状态、个人评分与删除链接查询经 `getDetailMetaPanelScope` / `queryDetailMetaOne` / `queryDetailMetaAll` 限定于元信息面板并排除公开短评区；只有明确登录且操作区可信时才更新标记，明确没有激活标记与 `.review-title` 时才清除，绝不把单页观察外推为账号全量。
- `FavoriteActressManager.sync` 维护在途单例 `syncPromise`，数据持久化于 IndexedDB `meta.fav_actresses`（通过串行 `writeChain` 在链内重读最新基线并应用增量变更，并由 `resetGen` 在 `resetMemory()` / `reloadFromDb()` 时使旧排队写失效），单页请求带 15 秒 `AbortController` 超时、分页循环带 `visited` URL 去重；仅当遍历完所有分页且 `!lastErr`、未触及页数或回路截断、未触发人数骤降熔断（熔断判定同样以 `!lastErr` 为前提，按纯数值基准 `LAST_ONLINE_COUNT_KEY` 比较；仅当此前 `< 10` 时才信任完整空集以支持真实清空全部关注）时才收敛本地集合并允许将已删除演员转入 `uncollectedStarIds`。中途分页报错且至少完成 1 页时只增量合并并保留基准，首页失败或读/写库校验失败则直接抛错；进程内 `starIdNamesMap` 映射设 1000 条上限并排除纯大写/标题式 ASCII 艺名误判 `starId`，同步返回值明确携带 `complete`、`truncated`、`circuitBroken`、`error` 等状态。
- `FavoriteEntityManager` 管理系列、片商、导演、番号系列四类原生收藏（`meta.fav_entities_v1`），并由 `FavoriteActressManager.harvestFromDoc` / `sync` 同步结构化演员镜像（`actors` 分支）。四类各自请求 `/users/collection_{kind}`，带 1200ms 礼貌间隔、`maxPages = 100`、`visited` 去重、15 秒超时、重定向路径校验与按类数值基线（`javdb_fav_ent_online_count_{kind}`）防灾熔断；仅完整遍历且未熔断时替换该类，其余情况按 `id` 并集合并。后台 `autoSync()` 受 24h 成功冷却与 6h 尝试冷却约束；访问收藏页或实体页时以零请求顺路更新本地态。
- 清单轻量同步 `syncListMeta` 与全量同步 `runSync` 通过 `queue.running`、`metaSyncPromise` 与 `listsWriteVersion` 互斥：`runSync` 启动后递增 `listsWriteVersion` 并等待在途 `metaSyncPromise` 退出，`syncListMeta` 在抓取与 `dbPutLists` 写回前校验 `queue.running` 与版本未变化，避免并发读写 `lists` 仓库导致名称或计数回退。

## 顺序与代码入口

```mermaid
sequenceDiagram
  participant E as runSync / syncReviewStatus
  participant F as 清单分页循环 / fetchReviewVideos
  participant G as 完整性守卫
  participant D as dbAllMovies / workNoteCodeSet
  participant W as 批量写回
  E->>F: 记录 syncStartAt，先抓取
  F-->>E: 页面快照、失败或截断结果
  E->>G: selectedSet、protectedListIds、listsComplete、starFetchComplete
  G-->>E: 本次允许仲裁的范围
  E->>D: 读取本地快照并预读作品备注集合
  D-->>E: 待 diff 的记录与保留依据
  E->>E: diff 时按入口复核适用时间戳与用户资产
  E->>W: dbPutMovies，随后 dbBulkDelete；清单同步再 dbReplaceLists
```

清单抓取没有独立的 `fetchFullList` 入口：`fetchAllListIndex` 读取索引（50 页上限，超限时设置 `truncated` 标志），`runSync` 内部循环经 `listPageUrl`、`fetchListDocWithRetry` 和 `parseListPage` 抓内容页。`fetchReviewVideos` 统一处理标记页与评分分桶的翻页（`findReviewNextPage` 经 `preserveBaseQueryParams` 保留 `star` 等基址查询参数）、重试、`normalizeVisitedUrl` 去重、`_finalUrl` 校验和截断信号（含翻页回路 `truncatedByLoop`）；`syncReviewStatus` 只在普通标记列表完整且非异常全空时预读 `workNoteCodeSet`。

清单索引成功后、抓取各清单内容页之前，当前实现会逐条删除旧的 `favorited` 清单缓存。它属于索引替换阶段的提前写入，不是可回滚事务的一部分；下表中的“不写”“中止”只约束本轮作品 diff 和本轮清单内容结果，包括后来失败或取消也不能撤销这项缓存清理。

## 状态与提交边界

| 状态 | 增量合并 | 清字段或移除归属 | 删除作品记录 | 中止与写入边界 |
|---|---|---|---|---|
| 覆盖范围成功完整 | 允许 | 允许，仅限该范围 | 仅无剩余清单、标记、元数据纠错和备注时允许 | 先构造 diff，再分批写入 |
| 抓取失败或异常空抓 | 已成功范围可合并 | 失败/空抓清单列入保护并保留其旧 `scrapedCount`；普通标记页失败或双列表均 0 条（本地有标记时）禁止清理 | 受保护、全量 0 条或普通标记页失败/异常空抓时禁止 | 索引失败整次中止；全量同步 0 条且本地有归属记录时中止写入；评分分桶失败只降级评分收敛 |
| 缺页或截断 | 只允许已观察部分 | 已登记保护的清单（含 `pageLimitLists` 与索引 50 页截断未覆盖清单）与 `truncated` 标记页禁止 | 同左 | `runSync` 将触及页数上限或索引截断漏列的清单加入 `protectedListIds`，索引截断时改用 `dbPutLists` 增量写回清单；`fetchReviewVideos` 遇规范化重复下一页 URL 时置 `truncated: true` 与 `truncatedByLoop` |
| 读到登录页 | 否（不提交本轮结果） | 否 | 否 | `LOGIN_REQUIRED` 在提交本轮结果前中止；索引阶段的 `favorited` 缓存清理不回滚；入口的不明确登录态也不能启动 |
| 同步期间新写入 | 观察到的新值可合并（`syncReviewStatus` 的 `upsert` 对 `reviewSyncedAt > syncStartAt` 仅刷新列表官方字段并保留本地标记与评分） | `runSync` 对时间戳晚于起点的记录保留受保护清单与跳过删除仲裁；`syncReviewStatus` 清除分支先核对 `reviewSyncedAt <= syncStartAt`；`applyDetail`、`fetchAndSaveDetail`、`runComplete`、`runBatchCloudCheck`、`handleReviewWrite`、`runPassiveCollect` 与 `applyAndCommitListChange` 均在异步/网络边界后重读 `latest`、按起点时间戳保护并发标记并以 `latest` 为基底局部提交；单条清单/弹窗/评价写入经 `enqueueMovieWrite` 按番号串行 | `dbPurgeOrphanMovies` 在 `['movies', 'notes']` 单事务内原子复核备注与归属后再删（其余单条写路径均已完成写前复核） | 时间守卫不是事务锁，也不撤回其他字段写入 |
| 读取备注失败 | 不提交本轮 `movies` diff | 否 | 否 | `workNoteCodeSet` 异常进入整次中止；单条 `hasWorkNote` 按有备注保护 |
| 用户取消 | 抓取阶段不写本轮结果 | 抓取阶段禁止 | 抓取阶段禁止 | `ABORT` 在提交本轮结果前中止；索引缓存清理不回滚；进入 diff 或分批写回后取消更不等于回滚 |
| 旧回包、多标签页 | 已有分支可合并，但无统一新旧仲裁 | 只能依赖各删除分支的既有复核 | 同上 | `queue.running` 仅是本标签页串行；没有跨标签互斥或全局回包代次；写库成功后经 `favSyncChannel` 广播 `movie`/`list`/`gallery`/`note` 变更供其他标签页刷新缓存与视图 |

## 状态量的不同语义

- `protectedListIds` 是单次 `runSync` 的内存集合，由抓取失败清单、索引计数非零但实抓 0 部的异常清单、触及页数上限的 `pageLimitLists` 清单以及清单索引超过 50 页截断时未覆盖的本地清单共同组成，合入阶段既保护这些清单归属也不删除相关记录。
- `listSyncedAt` 表示作品入库或清单归属写入的时间；全量重抓但归属顺序不变且内容集合未变时不刷新（有序比较替换为集合相等判定），不能当作“上次完整同步时间”。
- `reviewSyncedAt` 表示标记相关路径最近写入的时间，部分路径即使状态未变也会刷新；它用于特定并发与评分清除判断，不是全账号快照代次。
- `updatedAt` 只在 `dbPutMovie` / `dbPutMovies` 发现字段缺失时补写，保留首次入库值，不是最后修改时间，也不能替代各用户资产自己的时间戳。
- `detailHref` 在 `applyAndCommitListChange`、`runPassiveCollect`、`handleReviewWrite`、`fetchAndSaveDetail` 及服务端回填前须经 `isValidDetailHref` 校验，旧记录缺有效路径时由 `resolveDetailHrefByCode` 补齐；`diffDetail` 在非空前提下对比 `actors` 与 `categories` 变更；`isStrictlyUnmarkedOnDetail` 作为 `runPassiveCollect` 与 `runComplete` 共用的严格未标记 DOM 守卫；`dbPurgeOrphanMovies` 始终豁免 `customMeta` 与备注，扫描候选后在 `['movies', 'notes']` 读写事务内原子复核并仅清理纯孤儿（可选开启且登录态明确时才清无清单仅标记记录），返回 `{ total, pureOrphans, unlinkedStatus }` 明细。

规则与验证入口见 [CODING_STANDARDS](../../CODING_STANDARDS.md) 的 `SYNC-WRITE-AFTER-FETCH`、`LIST-FINALURL-CHECK`、`LIST-SYNC-PROTECTED`、`SYNC-DELETE-SKIP-NEWER`、`REVIEW-SYNC-TRUNCATED`、`NOTE-READ-FAIL-KEEP`、`PASSIVE-LOGIN-GATE`、`FOLLOW-IDB-META-SERIAL`、`DELETE-RECHECK-LATEST`、`DETAIL-HREF-GUARD`、`PASSIVE-DIFF-NONEMPTY`、`ORPHAN-PURGE-BREAKDOWN`；定位见 [code-map](../agents/code-map.md)，验证见 [browser-checks](../agents/browser-checks.md)。相关决策为 [ADR-0020](../adr/0020-tri-state-login-detection.md)、[ADR-0041](../adr/0041-orphan-purge-exemptions.md) 与 [ADR-0046](../adr/0046-sync-completeness-scope.md)。
