# LTX 判定依赖从标签列表页增量爬取的本地索引

JAVDB 普通列表卡片的 DOM 里没有 LTX 标记，只有标签页 `/tags?c7=390` 按收录时间倒序列出 LTX 作品，所以脚本在本地维护一份影片 ID 与番号的索引，卡片角标、页内与收藏夹筛选、首页横轨都查这份索引。索引只从这个列表页获取：首次建库和手动刷新时全量翻页，日常巡检从第 1 页往后翻，遇到已收录的 ID 就停，因为收录倒序保证后面的作品都已收录。

## 备选方案

- **逐部请求详情页判断是否属于 LTX**：每部影片一次请求，详情页访问还会写进用户的浏览历史。
- **每次巡检全量重爬所有分页**：每天通常只新增几部，却要几十次请求。

## 后果

- 增量巡检的停止条件依赖标签页的收录倒序。JAVDB 改变这个页面的排序或分页方式时，巡检会漏收新片或每次翻完全部分页，需要重新评估。
- 未登录、会员拦截（`NEED_AUTH`）或 HTTP/网络/429/403 限流异常时，`fetchTagPage` 明确抛错并持久化冷却时间戳（`jhs_ltx_last_fail_at` 与 `jhs_ltx_rate_limit_at`），`ensureFresh` 及延迟 `idleTimer` / `requestIdleCallback` 回调在触发前再次核对冷却窗、缓存新鲜度（含 `needsFull` 缺口标记）、皮肤与 `ltxFeature` 开关，并在直接调用 `sync` 或 `ensureFresh(true)` 时取消排队定时器；首次建库未拉全所有分页时保持 `ts = 0`，增量巡检翻满 15 页上限（且站点还有更多分页）或中途报错仍未接上旧索引时不推进 `ts` 并写入 `needsFull = true` 与冷却窗，使下次合格巡检走全量分支补齐缺口且不提前覆盖既有历史 ID，强制或补齐全量同步出现部分翻页失败时与旧索引合并而不覆盖丢失，结果若比旧索引骤降超过 50% 则拒绝替换旧索引。
- 详情页磁力标注与类别高亮先经 `LtxIndexManager.isLtx` 校验，页内 `vft=6` 筛选由独立插件开关 `ltxInPageFilter`（默认开启，且依赖 `ltxFeature`）控制，SPA 换页或关闭 `ltxInPageFilter` 时调用 `LtxViewManager.resetFilter()` 复位页内筛选态，关闭 `ltxFeature` 时同步通过 `FAVUI.syncLtxPluginUI()` 复位收藏夹筛选开关。
