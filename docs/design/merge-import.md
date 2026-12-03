# 合并导入的字段算法与恢复边界

`importJSON` 的合并模式先为同一番号选择一条完整作品记录作基底，再回填受保护字段；它不是逐字段取并集，也不是按记录时间做整行最后写入者获胜。以下只描述当前算法，权重与方向均可随代码评审调整。

## 基底选择

两台设备的快照可能分别补全不同字段，而作品记录的 `updatedAt` 只在没有值时由写入函数补成当前时间，不能判断哪份快照较新。因此 `fieldRichness` 用官方元数据丰富度选基底：标题、日期、两类封面、时长、片商、系列、导演、JAVDB 评分这些字段为真各加 1；演员、类别非空各加 2；`detailComplete` 为真加 5。它是当前启发式权重，不是永久常数。

`fieldRichness(nv) >= fieldRichness(old)` 时导入记录胜出，相等也取导入基底；否则保留本地基底。落败方独有的官方元数据会被舍弃，之后只能由同步、被动采集或补全信息重新取得，不能宣称逐字段保留了全部元数据。

## 同番号字段冲突表

| 字段 | 合并导入的当前方向 | 非空传播与空值边界 |
|---|---|---|
| 官方元数据 | 跟随丰富度基底 | 不与另一基底逐字段合并 |
| `listIds` | 本地与导入取并集 | 任一空数组不删除另一方归属 |
| `customMeta` | 仅一方存在则取该方；双方存在按自身 `updatedAt` 取新，相等取本地 | 一方缺失不删除另一方；没有逐差量字段合并 |
| `reviewStatus` | 导入非空优先，否则本地，再否则 `null` | 导入空值不能撤销本地标记；非空也不比较新旧（[#23](https://github.com/9E307/JavdbEmbySkin/issues/23)），与评分分别计算还可能组合出不一致状态（[#11](https://github.com/9E307/JavdbEmbySkin/issues/11)） |
| `reviewSyncedAt` | 导入有标记时取导入时间，否则取本地时间，再否则 `null` | 不比较时间新旧，也不必然跟随上一步最终标记的来源 |
| `userScore` | 本地正数优先，否则导入正数 | 只检查数值且大于 0；两端都不满足就从基底删除，0、`null`、缺字段不传播，也未在此完整校验 1～5 整数 |
| `views` | 两边取最大值，缺省按 0 | 最大值会写回任一基底，包括 0 |
| 旧版 `notes` 字符串 | 导入非空优先，否则本地 | 空串不清空本地；没有比较新旧，旧快照可覆盖本地较新值（[#23](https://github.com/9E307/JavdbEmbySkin/issues/23)） |
| `customCover` | 导入非空优先，否则本地 | 空串不清空本地；没有比较新旧，同样受 [#23](https://github.com/9E307/JavdbEmbySkin/issues/23) 约束 |
| 其他字段及时间戳 | 跟随基底 | 受保护字段被显式回填，其余字段不做非空联合 |

一次导入中同一番号只定稿第一条；本地有、备份没有的作品记录不进入删除流程。备份里的清单、画廊、演员性别和 `meta` 也是按主键写入，合并模式不会因文件缺少某项而删除本地项。

独立 `notes` 表不与旧版字符串共用算法：同 key 时本地 `updatedAt` 严格较大才保留本地，相等取导入，本地没有的备注直接补入。若合并模式读取本地备注失败，当前空 `catch` 会继续写入备份备注列表，因而不能把它描述成失败保护（[#22](https://github.com/9E307/JavdbEmbySkin/issues/22)）。

## 三种恢复边界

- 本地文件合并导入：`doImport` 第一轮确认选择合并，`importJSON(obj, false)` 不清空仓库、不删除本地记录。
- 云端备份恢复：WebDAV 与 Git 的“恢复导入”都不传覆盖参数，只能进入上述合并模式；“恢复”在这里始终是合并导入。
- 本地文件覆盖导入：第二次确认后才以 `overwrite=true` 清空 `lists`、`movies`、`gallery`、`meta`、`actorGenders`、`notes`，再只写备份内容；当前确认文案没有明确列出演员和作品备注会被清空（[#21](https://github.com/9E307/JavdbEmbySkin/issues/21)）。

作品记录和各仓库均分批写入，不提供一个跨全部仓库的原子事务；某批失败时，先前批次已经提交。按番号或其他主键重复执行同一合并导入可以补齐未写记录，且不删除本地已有数据，不等于整个导入具有事务回滚能力。

被动采集产生的基底内容也有既有边界：`diffDetail` 当前不把演员、类别单纯增删列为变化，而 `runPassiveCollect` 在无变化时提前返回，可能让官方元数据保持旧值并影响后续备份基底（[#14](https://github.com/9E307/JavdbEmbySkin/issues/14)）。这是输入数据风险，不应被解释成 `fieldRichness` 应保证的语义。

规范见 [ADR-0025](../adr/0025-merge-richness-base-protected-fields.md) 与 [CODING_STANDARDS](../../CODING_STANDARDS.md) 的 `MERGE-NO-DELETE`、`MERGE-PROTECTED-FIELDS`、`MERGE-LISTIDS-UNION`、`MERGE-META-NOTES-TS`、`MERGE-VIEWS-MAX`、`IMPORT-OVERWRITE-ALL-STORES`；浏览器验证见 [browser-checks](../agents/browser-checks.md) 的“云端备份与合并导入”。
