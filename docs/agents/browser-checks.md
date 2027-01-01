# 浏览器检查

改动某个子系统后，在浏览器里按对应一节执行。交付时把执行结果写进报告；不能自己执行的步骤，按 `AGENTS.md` 第七节第 5 项写清楚交给用户。机械检查见 `AGENTS.md` 第七节。

每个子系统里的检查步骤，其方括号内容是稳定 ID。新步骤在所在子系统末尾追加编号，不重排或复用已有编号。报告结果用 ID 标注，区分通过、未预期失败、已知失败（#issue）、未验证和不适用。

「已知问题：#issue」是索引，不是把缺陷当作预期行为。出现这个标记时，若复现同样失败，记为已知失败；若场景无法执行或结果取决于 issue 中的实测项，记为未验证并附编号；已经通过则复核对应 issue 是否可以关闭。没有标记的检查失败，先按本次回归排查，不能默认归入旧问题。

## 通用说明

1. **默认前提**：已安装改动后的脚本，已登录 JAVDB，皮肤开启，经典风格、标准网格、融合封面模式。步骤另有说明的除外。
2. **模拟首次安装**：在新的隐身窗口打开 JAVDB，或在页面控制台执行 `localStorage.clear()` 后刷新。
3. **检查皮肤关闭复原**：点皮肤开关关闭皮肤，不刷新页面，确认 `<html>` 的 `className` 不含 `emby-`，页面上没有 `#javdb-emby-skin` 样式表和脚本注入的节点，原生页面外观与未安装脚本时一致。
4. **看脚本发出的请求**：`GM_xmlhttpRequest` 发出的请求不出现在页面开发者工具的 Network 面板，要在脚本管理器扩展的后台页里看（Chrome 扩展管理页打开开发者模式，检查 Tampermonkey 的 service worker 或背景页）。页面 `fetch` 发出的请求仍在页面 Network 面板。
5. **看收藏库数据**：开发者工具 Application → IndexedDB → `javdb_emby_fav`；榜单缓存在 `javdb_top250_cache`。
6. **三套视觉风格**：在设置中心切换经典、毛玻璃、液态玻璃，各看一遍。

## 一、架构与基础设施

### 单文件架构、元数据与版本号

1. **[ARCH-01]** 在 Tampermonkey 中安装改动后的文件，打开 `javdb.com` 首页。预期：控制台出现 `[JAVDB→Emby] 脚本已注入页面`，没有 `ReferenceError` 或 `SyntaxError`。
2. **[ARCH-02]** 按通用说明第 2 条模拟首次安装，访问首页和任一详情页。预期：页面保持原生样式，左下角出现皮肤开关 `#javdb-emby-toggle`，控制台没有报错。
3. **[ARCH-03]** 开启皮肤，打开设置中心「关于与说明」。预期：显示「当前版本 v…」，与 `@version` 相同；联网时后面出现「(已是最新)」或「(发现新版本 v…)」。
4. **[ARCH-04]** 打开 `https://example.com/javdb.com/`。预期：Tampermonkey 显示脚本已匹配，但控制台没有 `[JAVDB→Emby]` 日志，页面没有变化。
5. **[ARCH-05]** 在开发者工具里屏蔽 `fonts.googleapis.com` 后刷新页面。预期：皮肤、卡片和收藏夹正常显示，图标位置显示英文单词（如 `expand_more`），按钮仍可点击。
6. **[ARCH-06]** 屏蔽 `cdn.jsdelivr.net`，在 Chrome 中打开一部有 DMM 预告片的详情页，点预览栏的 `full_hd` 按钮打开高清预告片播放器，切到「DMM HLS 自适应 (m3u8)」线路。预期：这条线路无法播放，其他线路和详情页其余功能正常。
7. **[ARCH-07]** 在页面控制台的顶层上下文执行 `Object.keys(window).filter(k => /FAV|emby|Gfriends|Actress/i.test(k))`。预期：结果最多只有 `FAV`、`FAVUI`。
8. **[ARCH-08]** 验证 `@noframes` 与控制台日志卫生：检查元包含 `// @noframes` 与 `// @grant unsafeWindow`（无未使用的 `GM_registerMenuCommand`/`GM_setClipboard`），并在同源/跨域 `<iframe>` 内检查脚本顶层 `window.top !== window.self` 守卫不注入节点；浏览触发短视频预览后确认控制台无 `[JAVDB→Emby Video]` 调试输出，`#efav-db-error` 错误提示的清理/导出动作改为 `addEventListener` 绑定而非内联 `onclick`。
9. **[ARCH-09]** 验证 GreasyFork 切分发行版：确认元数据含 `// @grant GM_getResourceText`、指向 `gf-v*` Tag 且带 64 位小写十六进制 `#sha256=` 的 `// @resource embySkinCSS` 与 `// @require .../lib-features.js#sha256=...`；安装后开启皮肤，在经典 / 毛玻璃 / 液态玻璃三套风格下检查 `#javdb-emby-skin` 样式生效且无 `--e-accent` 未替换的 `__EMBY_ACCENT__` 占位符；抽查由 `lib-features.js` 提供的代表功能（液态玻璃折射、TOP250 面板、统计中心、高清预告片入口或 LTX 滑轨）均正常初始化且无 `ReferenceError`；关闭皮肤后原生页面完整复原；访问登录页无注入；屏蔽或清空外部资源返回空值时控制台仅输出 `外部样式资源 embySkinCSS 加载为空` 提示，不抛出未捕获异常。

### 本地存储（IndexedDB 与内存缓存）

1. **[DB-01]** 按通用说明第 5 条打开收藏库。预期：`javdb_emby_fav` 版本为 15，有 `lists`、`movies`、`meta`、`actorGenders`、`gallery`、`notes` 六个仓库（且 `movies` 仓库不保留旧版零引用索引）；`javdb_top250_cache` 有 `cache_items`；控制台出现 `[JAVDB→Emby] [DIAG] dbOpen 成功`，页面顶部没有 `#efav-db-error` 提示。
2. **[DB-02]** 在设置中心「数据管理」点「导入数据」，选一份包含几千部作品的备份，第一个确认框选「确定」（合并导入）。预期：导入过程中页面能响应滚动，完成后收藏夹作品数与备份一致；再合并导入一次同一文件，数量不变。
3. **[DB-03]** 在设置中心「插件管理」开启「状态快捷标记和预览图」（默认关闭），在收藏夹里找一张只有想看标记、不属于任何清单的卡片，悬停后点「删除」并确认。预期：不刷新页面，约 300ms 后这张卡片从列表消失。
4. **[DB-04]** 在详情页灯箱里收藏一张剧照后立即切到下一张。预期：新剧照的收藏按钮显示未收藏；切回刚才那张显示已收藏；刷新后在首页「预览画廊」标签里能看到这张剧照。
5. **[DB-05]** 在首页「TOP250」标签浏览几页 TOP250，其中有未收藏的作品。预期：`movies` 的行数不变，`cache_items` 的行数增加；之后打开收藏夹，没有弹出自动清理的提示。
6. **[DB-06]** 同「凭据与备份安全」第 1 步。
7. **[DB-07]** 打开两个 javdb.com 标签页，先在设置中心「数据管理」点「导出数据」保存备份，再在其中一个标签页的控制台执行 `const r = indexedDB.deleteDatabase('javdb_emby_fav'); r.onblocked = () => console.log('blocked'); r.onsuccess = () => console.log('deleted')`。预期：只打印 `deleted`，不打印 `blocked`；硬刷新后库被重建为六个空仓库，导入刚才的备份后数据恢复。
8. **[DB-08]** 在页面控制台执行 `typeof window.__efavResetDb`，再打开设置中心「数据管理」查看「清空本地所有数据库」描述并点「清空数据库」（确认框内点取消）。预期：`typeof window.__efavResetDb` 为 `'undefined'`；描述和确认框均列出清单、影片、预览画廊、演员与作品备注、演员性别表、元数据与缓存六项，点取消不清空任何数据。

### 网络调度层

1. **[NET-01]** 在脚本管理器编辑器里，临时在 `const gmHttp = {…};` 之后插入下面的代码，保存后刷新任意 JAVDB 页面，等控制台输出，验证完删除：

   ```js
   setTimeout(async function () {
     const u = 'https://httpbin.org/delay/1?_net=' + Date.now();
     const a = GM_xmlhttpRequest({ method: 'GET', url: u, onabort: function () { log('A abort'); }, onload: function () { log('A load'); } });
     GM_xmlhttpRequest({ method: 'GET', url: u, onload: function (r) {
       log('B load ' + r.status);
       setTimeout(function () {
         const tc = Date.now();
         GM_xmlhttpRequest({ method: 'GET', url: u, onload: function () { log('C load ' + (Date.now() - tc) + 'ms'); } });
       }, 0);
     } });
     a.abort();
     for (const st of [429, 403]) {
       const t = Date.now();
       await gmHttp.get('https://httpbin.org/status/' + st).catch(function (e) { log(st + ' ' + e.message + ' ' + (Date.now() - t) + 'ms'); });
     }
   }, 3000);
   ```

   预期：出现 `A abort`，不出现 `A load`；约 1 秒后出现 `B load 200`；`C load` 的耗时只有几毫秒（命中备忘，说明包装生效）；`429` 一行耗时不少于 2400 毫秒（两次退避等待）；`403` 一行只有一次请求的耗时。
2. **[NET-02]** 打开「手气不错」标签，连续点三次「换一批」。预期：每次列表都不同，不会拿回上一批。
3. **[NET-03]** 在设置中心「云端备份 (WebDAV/Git)」点「立即备份到 Git」，随即点「查看 Git 备份」。预期：刚上传的文件在列表里。改一条收藏后再上传、再查看。预期：新文件同样立即出现。用「立即备份到 WebDAV」「查看 WebDAV 备份」重复一遍。预期：结果相同。
4. **[NET-04]** 把 Git 访问令牌改成无效值后点「测试 Git 连接」。预期：一次请求的时间内就显示失败，没有额外 1～2 秒的重试等待。
5. **[NET-05]** 打开一部有高清预告片的详情页，打开高清预告片播放器。预期：线路探测、播放和下载正常。
6. **[NET-06]** 验证 `#217`、`#195`：初次加载超过 512KB 的文本资产（如 Gfriends `Filetree.json`）后不进入 5 分钟 `__gmMemo`；第三方只读接口（翻译、Wikipedia、Gfriends、外部播放站与预览嗅探外站、DMM 预告）均携带 `anonymous: true` 不附带站内 Cookie，而 JAVDB 同源接口仍保持 `same-origin`。

## 二、用户数据

### 个人评分与 JAVDB 评分

1. **[SCORE-01]** 在设置中心「插件管理」开启「状态快捷标记和预览图」（默认关闭），在列表页悬停一张未标记的卡片，点「已看」，在评分浮层点 3 星。预期：提示「已标记为「看過」(3星)」，状态按钮填充 3 颗星，悬停提示「已看 (我的评分: 3 星)」；按通用说明第 5 条查看 `movies`，该番号的 `reviewStatus` 为 `watched`、`userScore` 为 3，`rating` 仍是 JAVDB 评分。
2. **[SCORE-02]** 打开一部收藏库里已有、标记为看过但没有个人评分的作品的详情页，再查看这条作品记录。预期：`userScore` 为 `null` 或不存在，`rating.score` 等于页面「評分」栏的数值；卡片悬停提示「已看 (未评分)」。
3. **[SCORE-03]** 对第 1 步的卡片点「删除」并确认。预期：作品记录的 `reviewStatus` 为 `null`，`userScore` 不存在，状态按钮回到未标记。另找一张卡片先点「想看」，再点「已看」评 2 星，然后在 JAVDB 原生详情页把它改回想看。预期：再次打开该详情页后，作品记录里没有 `userScore`。
4. **[SCORE-04]** 同「云端备份与合并导入」第 1 步。
5. **[SCORE-05]** 在另一个浏览器的 JAVDB 原生页面修改某作品的个人评分，回到本机打开收藏夹，在「获取和整理收藏」里点「同步想看/看過」。预期：本地个人评分更新为 JAVDB 上的分值。
6. **[SCORE-06]** 同「清单、想看/看过标记与收藏女优同步」第 8 步。
7. **[SCORE-07]** 收藏夹排序选「评分 高→低」。预期：顺序与卡片信息行的 JAVDB 评分一致，与个人评分无关。
8. **[SCORE-08]** 同「登录态与孤儿清洗」第 1 步。

### 被动采集与用户数据保护

1. **[COLLECT-01]** 打开一部收藏库里已有的作品的详情页，点演员行的「编辑演员」，用演员右上角的按钮从本片中排除一位官方演员，刷新页面。预期：该演员仍显示为已排除，设置中心「元数据纠错管理」表格里有该番号。
2. **[COLLECT-02]** 找一部收藏库里已有、没有其他元数据纠错的作品，把页面上已有的一位官方演员添加为自定义演员，刷新详情页。预期：提示「已根据网页修正 {番号}：…官方更新自愈合流」，「元数据纠错管理」表格里不再有该番号。
3. **[COLLECT-03]** 打开一部未收藏作品的详情页。预期：收藏夹中不出现该番号。
4. **[COLLECT-04]** 刷新一部收藏库里已有的作品的详情页。预期：同一番号的「已根据网页修正」提示最多出现一次。
5. **[COLLECT-05]** 退出登录，打开一部本地标记为想看的作品的详情页。预期：本地标记和作品记录都不变。
6. **[COLLECT-06]** 在另一台设备上或停用脚本时，取消一部作品的想看标记（该作品不属于任何清单，但有作品备注），再在已登录、启用脚本的浏览器打开它的详情页。预期：作品记录保留，标记清空，备注仍在。对一部无清单、无纠错、无备注的作品重复同样操作。预期：作品记录从收藏库删除，并提示「已根据网页修正 {番号}：标记状态→取消想看，已从收藏夹移除」。
7. **[COLLECT-07]** 已登录，在详情页用原生按钮取消一部不属于任何清单、有元数据纠错的作品的标记。预期：作品记录与纠错保留，只清除标记。
8. **[COLLECT-08]** 在设置中心「元数据纠错管理」点「⚡ 一键检查列表番号 JAVDB 官方更新并自愈」。预期：进度逐条推进，单条失败不中断；官方元数据已吸收的纠错被清除，这些作品的演员、类别等显示内容与 JAVDB 当前数据一致，没有缺项。
9. **[COLLECT-09]** 先在已收藏作品的控制台注入非空官方字段（如 `maker`/`series`）后打开部分字段缺失的详情快照触发 `fillDetailFromPage`，确认既有非空 `maker`/`series`/`director`/`actors`/`categories` 不被空值覆盖；再打开一部未入收藏库的作品详情页操作元数据纠错浮层，或在对已入库作品保存纠错前先从 IndexedDB 删除该记录再点击保存。预期：未入库或记录已删时不会通过纠错新建记录，保存返回失败并不写回幽灵记录。
10. **[COLLECT-10]** 验证 `#13`、`#14` 与 `#20` 边界：（a）在清单与收藏写入路径校验 `isValidDetailHref` 并对缺有效 `/v/` 路径的旧记录触发 `resolveDetailHrefByCode` 修复；预期非合法详情路径不会污染记录，`detailHref` 恢复可用；（b）在收藏库已有作品的详情页模拟官方新增/改名或删减演员、类别后再刷新触发 `runPassiveCollect`；预期 `diffDetail` 正确识别变更并更新本地记录；（c）将导航栏登出/登录状态伪造为未知态后进入收藏夹，再在登录态明确时点设置中心 `#btn-data-purge`；预期自动清洗只删纯孤儿而保留带标记藏品，手动清洗弹出包含纯孤儿与无清单仅标记分别计数的明细且 `customMeta`/备注作品全数豁免。
11. **[COLLECT-11]** 多语言元数据防重复与纯本地一键统一：（a）在设置中心「数据管理」确认新增「收藏库主语言」（`#fav-lib-locale`），切换 JAVDB 至繁体中文或 English 后浏览一部已入库（主语言为简体中文）的作品详情页，确认不触发跨语言差异 Toast、`categories`/`director`/`maker`/`series`/`duration` 未被异种语言覆写，且评分/日期/标记仍正常同步；（b）在收藏库故意构造同 `href`（如 `/tags?c7=28`）不同语言标签（如 `单体作品` / `單體作品` / `Solowork`）的两部作品后打开筛选弹窗，确认类别仅展示 1 条合并项且搜索任意语言均可命中，勾选后同时筛出多语言版本作品；（c）在「获取和整理收藏」点击「统一多语种标签与实体名」，确认先弹纯本地统计预览框且不发网络请求，确认后执行将历史重复标签/实体名/时长归正回主语言且清单/评分/备注/纠错保持不变。
12. **[COLLECT-12]** 官方 5 类标签目录按需同步与全库转简中：（a）将设置中心「收藏库主语言」设为 `简体中文`、保持 JAVDB 网页在简体中文界面，点击「获取和整理收藏 → 统一多语种标签与实体名」，确认依次只读请求 `/tags`、`/tags/uncensored`、`/tags/fc2`、`/tags/western`、`/tags/anime`（无 `/v/` 请求、无 `?locale=` Cookie 改写），并缓存至 `meta.official_tags_dict_v1`；（b）确认预览框显示「已同步官方 5 类标签目录」与待归正数量，执行后筛选弹窗类别从 `單體作品` / `已婚婦女` / `業餘` 统一显示为 `单体作品` / `已婚妇女` / `业余` 且计数不变；（c）若网页语言与目标主语言不一致且无对应缓存，确认首页 `/tags` 语言检测立即中止并提示切换网页语言，不继续请求后 4 页。

### 登录态与孤儿清洗

1. **[LOGIN-01]** 退出 JAVDB 登录，在设置中心「插件管理」开启「状态快捷标记和预览图」（默认关闭），在列表页卡片上分别点「想看」「已看」，再对一张本地已有标记的卡片点「删除」。预期：每次都提示未登录，点「已看」时提示「⚠️ 未登录 JAVDB 账号，无法标记，请先登录！」且不弹评分浮层；按通用说明第 4 条看请求，没有发往 `/reviews` 的 POST；本地作品记录不变，收藏夹里不出现新番号。
2. **[LOGIN-02]** 未登录时，在详情页演员的实体悬浮卡上点收藏，再打开一位女优的演员页点原生收藏按钮。预期：悬浮卡提示「⚠️ 未登录 JAVDB 账号，无法收藏演员，请先登录！」，该演员不出现红心角标。
3. **[LOGIN-03]** 未登录时，在详情页点圆形按钮。预期：「存入清單」和「看過」提示未登录，「想看」跳转到登录页。
4. **[LOGIN-04]** 已登录，打开列表页后在另一个标签页登出，回到原标签页点卡片的「想看」。预期：提示以「标记失败」开头，本地作品记录不变。
5. **[LOGIN-05]** 同「清单、想看/看过标记与收藏女优同步」第 12 步。
6. **[LOGIN-06]** 已登录，准备五部都不属于任何清单的作品：只标想看、标看过并评分、标看过并加元数据纠错、标想看并写作品备注，以及一部先标想看、再用卡片「删除」取消标记的作品。刷新收藏夹。预期：只有取消了标记的那条被清理。
7. **[LOGIN-07]** 接上一步，在设置中心「数据管理」的「深度清理无归属残留作品」一行点「清理残留」，询问框选「取消」。预期：剩下的四条作品记录都在。再点一次，选「确定」。预期：只标想看、标看过并评分的两条被清理，带纠错和带备注的两条保留。
8. **[LOGIN-08]** 重新准备第 6 步的作品后退出登录，不打开收藏夹，直接在设置中心点「清理残留」。预期：不弹询问框，只剩带纠错和带备注的两条。重新登录后在收藏夹执行「同步想看/看過」。预期：被清理的标记和个人评分从账号恢复。
9. **[LOGIN-09]** 已登录，在详情页以外的页面打开设置中心，用开发者工具删掉页面上所有 `.navbar` 节点，再点「清理残留」。预期：不弹询问框，只清理孤儿作品，不属于清单但有标记的作品记录全部保留。
10. **[LOGIN-10]** 准备一部无清单、有标记且带 `views` 或 `customCover` 的作品后退出登录，打开首页「收藏夹」标签触发自动清洗（不点「清理残留」）。预期：只清理纯孤儿，该无清单标记记录及其 `views`/`customCover` 完整保留；随后到设置中心点击「清理残留」，才在明确的未登录态将其清理（带 `customMeta` 或备注的仍保留）。
11. **[LOGIN-11]** 验证 `#29` 跨标签会话失效返回 HTTP 422 提示：已登录并开启皮肤与「状态快捷标记和预览图」，打开两个列表页标签，在 A 标签登出后回到 B 标签不刷新，点卡片「想看」或在详情页演员悬浮卡点收藏。预期：无论服务端返回 302 还是 HTTP 422，均弹出包含“请刷新页面或重新登录”的明确提示，且本地记录不被改写。

### 云端备份与合并导入

1. **[MERGE-01]** 把作品 A 加入清单 L1 并评 4 星，在设置中心「数据管理」点「导出数据」。再把 A 加入清单 L2、个人评分改为 2 星，另收藏一部作品 B。点「导入数据」选刚才的备份，第一个确认框选「确定」（合并导入）。预期：A 同时属于 L1 和 L2，个人评分为 2 星，B 仍在收藏夹中。
2. **[MERGE-02]** 导出备份后对作品 C 做元数据纠错并保存，再合并导入这份备份。预期：C 仍显示纠错后的片商、演员等字段。
3. **[MERGE-03]** 导出备份后修改某位演员的备注，再合并导入这份备份。预期：备注保持修改后的内容。
4. **[MERGE-04]** 导出备份后新收藏一部作品、在灯箱里收藏一张剧照、写一条作品备注，然后点「导入数据」选这份备份，第一个确认框选「取消」，第二个选「确定」（覆盖导入）。预期：三项新增内容都消失，完成弹窗里的清单、作品记录、备注计数与文件一致；打开那张剧照所在的详情页，收藏按钮为未收藏状态。
5. **[MERGE-05]** 配置 WebDAV 或 Git 后点「立即备份到 WebDAV」或「立即备份到 Git」，在备份文件列表里对这个文件点「恢复导入」。预期：确认框写明是合并导入、不会删除本地已有的记录；导入后，备份之后才收藏的作品仍在。
6. **[MERGE-06]** 对含上万条作品记录的备份做合并导入。预期：导入期间不出现「页面无响应」提示；按通用说明第 5 条查看，`movies` 的条数等于本地番号与文件番号的并集数。
7. **[MERGE-07]** 准备一份包含越界 `userScore`（如 `99`）、非 `'watched'` 状态下的 `userScore`、本地与备份不同时间戳 `reviewStatus`/`reviewSyncedAt`、以及本地已有非空 `customCover`/旧版 `notes` 的备份执行合并导入。预期：越界与非 `'watched'` 评分被清除，较新的 `reviewStatus`+`reviewSyncedAt` 成对获胜，本地非空 `customCover` 与旧版 `notes` 不被旧备份覆盖；覆盖导入确认窗同时列出全部六个仓库（清单/影片/预览画廊/演员与作品备注/演员性别表/元数据与缓存）；若合并导入前注入 `dbAllNotes()` 失败，导入立即中止且不写回配置或数据。
8. **[MERGE-08]** 在拥有大体积收藏库（导出 JSON 超过 10 MB）的环境下点击「立即备份到 Git」（及「查看 Git 备份」→「恢复导入」）。预期：状态栏显示备份大小与编码后体积且不卡死页面主线程；`PUT`/`DELETE` 请求 URL 不含 `?ref=` 查询参数，上传超时动态放宽至 120s～300s、下载超时放宽至 180s；若遇网络超时，错误提示附带体积/代理排查建议且不泄露任何凭据。

### 凭据与备份安全

1. **[CRED-01]** 在设置中心「云端备份 (WebDAV/Git)」填写并保存 WebDAV 密码和 Git 访问令牌，刷新页面，在控制台执行 `Object.keys(localStorage).filter(k => /git_token|webdav_pass|appAuthorization/.test(k))`。预期：空数组，`localStorage` 里也没有 `APP_AUTH_KEY` 对应的键；脚本管理器的存储页能看到 `jhs_sec_javdb_webdav_pass`、`jhs_sec_javdb_git_token`。
2. **[CRED-02]** 在脚本管理器存储页把 `jhs_sec_javdb_webdav_pass` 清空，在控制台执行 `localStorage.setItem('javdb_webdav_pass', 'legacy-test')` 后刷新。预期：`localStorage.getItem('javdb_webdav_pass')` 返回 `null`，存储页的 `jhs_sec_javdb_webdav_pass` 变为 `legacy-test`，打开设置中心时 WebDAV 密码框有值。
3. **[CRED-03]** 关闭「备份时同时备份登录凭证与API信息」，在设置中心「数据管理」点「导出数据」。预期：文件里 `__config.auth` 为空串，没有 `webdav`、`git`、`signature` 字段，`__config.settings` 里没有 `javdb_backup_include_auth`。打开开关再导出。预期：出现 `webdav.pass` 和 `git.token`；「云端备份 (WebDAV/Git)」里的开关和「数据管理」里的「导出时包含登录凭证与API信息」同时切换。
4. **[CRED-04]** 本机开关关闭，在备份 JSON 的 `__config.settings` 里加 `"javdb_backup_include_auth": "true"`、`"__proto__": "x"`、`"constructor": "y"`，在「数据管理」点「导入数据」选合并导入。预期：导入成功，开关仍为关闭，`localStorage.getItem('__proto__')` 和 `localStorage.getItem('constructor')` 都返回 `null`。
5. **[CRED-05]** 本机已保存 WebDAV 密码，在备份里写 `"webdav": {"url": "https://example.invalid/dav/", "user": "x", "pass": ""}` 后导入。预期：弹出确认框，列出旧地址和新地址。点「取消」。预期：设置中心里的地址和用户名不变。再导入一次，点「确定」。预期：地址变为新地址，密码框仍是原密码。
6. **[CRED-06]** 本机已有移动端令牌时，导入一份 `__config.auth` 为空串的备份。预期：存储页里 `SECRET_GM_PREFIX` 加 `APP_AUTH_KEY` 的值不变，设置中心「统计中心」仍显示「移动端授权」的截断预览。
7. **[CRED-07]** 打开设置中心。预期：WebDAV 密码框显示遮蔽后的已存密码。关闭设置中心后在控制台执行 `document.getElementById('wd-pass').value` 和 `document.getElementById('wd-pass').dataset.purged`。预期：分别是空串和 `'1'`。重新打开设置中心。预期：密码框被回填。
8. **[CRED-08]** 打开设置中心，在控制台执行 `const p = document.getElementById('wd-pass'); p.value = ''; p.dataset.purged = '1'`，再点「测试 WebDAV 连接」。预期：用已存密码连接成功；关闭并重开设置中心，密码框仍回填原密码。
9. **[CRED-09]** 同「拦截墙改道与播放站」第 7 步。
10. **[CRED-10]** 给一部作品写备注 `<img src=x onerror=alert(1)>`，在详情页和收藏夹查看。预期：备注按原文显示，不弹窗。
11. **[CRED-11]** 导入含多余白名单外键及 `concur` 并发设置项的备份后打开设置中心与详情页。预期：`CONCURRENCY` 与详情页外部播放按钮同步生效，未列在 `getBackupSettingKeys()` 的键不写入 `localStorage`；若在提供 GM 存储的环境里模拟 `GM_setValue` 抛错后通过 `#top250-login-modal` 提交登录，`secretSet` 弹出失败提示、登录弹窗保持打开并展示行内错误，且同源 `localStorage` 不残留令牌明文；切换到 `StatisticsCenter` 统计面板正常渲染无报错。
12. **[CRED-12]** 验证 `#147` 选填 DMM API 自定义凭据：打开设置中心「外部网站」查看 `#dmm-api-id`（`-webkit-text-security` 掩码显示）与 `#dmm-affiliate-id`（明文输入，三套视觉风格下可读性与简介对比度正常）；仅填一项点击「保存 DMM 凭据」时提示成对填写，两项成对保存后关闭面板检查两者 DOM 值已清空并带 `data-purged="1"`、重开面板可回填；关闭「备份时同时备份登录凭证与API信息」（或「数据管理」中的「导出时包含登录凭证与API信息」）导出时 `__config` 不含 `dmmApi`，导入空 `dmmApi` 备份不清空已存 DMM 凭据；点「清空并恢复默认」后恢复使用内置默认常量。

## 三、JAVDB 账号、同步与榜单

### 清单、想看/看过标记与收藏女优同步

以下操作都在收藏夹工具栏「获取和整理收藏」弹窗里进行，请求按通用说明第 4 条查看。

1. **[SYNC-01]** 准备一个超过 12 部作品的公开清单和一个「只對自己可見」清单，点「同步清单」，全选后点「开始同步」。预期：公开清单请求 `/lists/{id}?page=N`；私人清单直接请求 `/users/list_detail?id=…&page=N`，或者它的 `/lists/{id}?page=1` 被重定向到首页后改为请求 `list_detail`；两份清单的本地作品数与 JAVDB 一致，私人清单里没有首页作品。
2. **[SYNC-02]** 用开发者工具屏蔽某个清单第 2 页的请求后同步。预期：状态栏报该清单抓取失败；只属于该清单的本地作品和它们的清单归属都还在。
3. **[SYNC-03]** 只勾选清单 A 同步。预期：只属于清单 B 的作品及其 B 归属不变。
4. **[SYNC-04]** 在 JAVDB 把一部无标记、无纠错、无备注的作品移出它唯一所在的清单，再同步。预期：本地作品记录被删除。对一部有作品备注的作品重复。预期：作品记录保留，`listIds` 为空。
5. **[SYNC-05]** 点「同步想看/看過」。预期：翻页请求带 `page=2`、`page=3`……，不带 `cp`；本地想看、看过数量与 JAVDB 专属页一致，看过作品的个人评分（`userScore`）与 JAVDB 上的星级一致。
6. **[SYNC-06]** 在脚本管理器编辑器里临时把 `REVIEW_PAGE_LIMIT` 改为 1，在想看超过一页的账号上点「同步想看/看過」，验证后改回。预期：状态栏提示「标记数量超过单次同步上限，本次只写入新标记，未清理线上已取消的记录」，第一页以外的本地想看记录不变。
7. **[SYNC-07]** 在 JAVDB 取消一部只有标记、不属于任何清单的作品的想看，再同步。预期：本地作品记录被删除。对一部有作品备注的作品重复。预期：作品记录保留，`reviewStatus` 为 `null`。
8. **[SYNC-08]** 在开发者工具里屏蔽 `watched_videos?star=3` 的请求后点「同步想看/看過」。预期：同步完成，控制台出现「同步 3星评分分桶失败（保留既有本地评分）」，已有的本地个人评分都没有被删除。
9. **[SYNC-09]** 点「同步全部 5 类关注」（内部会先调用 `FavoriteActressManager.sync`）。预期：翻页请求间隔约 1.2 秒；完成后 `localStorage` 里 `javdb_fav_actresses_online_count` 等于 JAVDB 上的收藏女优数，`javdb_fav_actresses_sync_time` 更新为当前时间。
10. **[SYNC-10]** 把 `javdb_fav_actresses_online_count` 改为实际收藏女优数的 10 倍，再点「同步全部 5 类关注」。预期：IndexedDB `javdb_emby_fav` `meta` 表 `fav_actresses` 里的女优不减少，`javdb_fav_actresses_sync_time` 不变。
11. **[SYNC-11]** 把 `javdb_fav_actresses_sync_time` 设为 0、`javdb_fav_actresses_sync_attempt` 设为当前时间戳后刷新页面。预期：没有 `/users/collection_actors` 请求。再把 `javdb_fav_actresses_sync_attempt` 也设为 0 后刷新。预期：发起一次同步，尝试时间更新；随即再刷新，不再发起。
12. **[SYNC-12]** 退出 JAVDB 登录，依次点「同步清单」「同步想看/看過」「同步全部 5 类关注」。预期：每次都提示未登录，不发同步请求，本地数据不变。
13. **[SYNC-13]** 在脚本管理器里临时让 `findReviewNextPage` 返回已经访问过的 URL，验证后恢复。预期：下一次请求前停止翻页，`fetchReviewVideos` 返回 `truncated: true`，调用方只做增量合并，不把重复 URL 的停止当成抓全。
14. **[SYNC-14]** 验证同步并发与边界：清空少数线上关注（此前 `javdb_fav_actresses_online_count < 10`）并确认有旧版 `localStorage.javdb_fav_actresses` 时刷新并点「同步全部 5 类关注」，旧键迁入 IndexedDB `meta.fav_actresses` 后从 `localStorage` 删除，少量关注的真实清空能正常收敛为空集；清单触及页数上限时列表归属受 `protectedListIds` 保护且状态栏明确提示；顺序重排的同集合清单不刷新 `listSyncedAt`；`syncReviewStatus` 不清除 `reviewSyncedAt` 晚于 `syncStartAt` 的标记；`handleReviewWrite` 写入前重读最新记录合入并发修改的清单与纠错字段。
15. **[SYNC-15]** 验证 `#25`、`#44`、`#45`、`#46`、`#184` 修复：（a）在「同步全部 5 类关注」（`FavoriteActressManager.sync` 阶段）中途断开第 2 页网络或拦截首页失败/写库失败，确认中途失败只增量合并不把残缺数当成骤降熔断、不覆盖 `LAST_SYNC_KEY` 与 `LAST_ONLINE_COUNT_KEY` 且不清空 `uncollectedStarIds`，首页或读写库失败直接抛错并在设置/收藏交互中可见错误状态；（b）对全大写或首字母大写西文艺名（如 `MINAMO`、`Alice`）验证 `isLikelyStarId` 不误判，演员取消关注收敛后卡片不再持续标红心；长时间单页多次读取时 `starIdNamesMap` 容量始终不超过 1000 条；（c）在详情页触发 `runPassiveCollect` 部分自愈时确认未自愈字段仍保留在 `customMeta`；并发执行 `handleReviewWrite` 时以数据库最新 `latest.listIds` 为权威清单，并通过 `applyAndCommitListChange` 使 `handleListWrite`、`handleModalListCheck`、`syncWithSaveListModal` 在写/删前均重读最新记录保护并发资产。
16. **[SYNC-16]** 验证 `#187`、`#188`、`#221`：并发开启详情补全或性别探测后点击「取消」，确认多个并发 `throttledFetch` 立即协同中止且无未捕获 Promise 拒绝、`runPool` 最终汇报「已取消」或保留优先级更高的 `LOGIN_REQUIRED`；从收藏夹打开「收藏的清单」确认 `getStarredLists` 能完整列出含 `/users/list_detail?id=...` 链接的收藏清单。

### 排行榜与 TOP250

1. **[TOP-01]** 打开 `/rankings/movies` 并切换日、周、月榜。预期：保持原生页面，不出现 TOP250 面板。在地址后手动加 `#top250` 刷新。预期：hash 被去掉，仍是原生排行榜。
2. **[TOP-02]** 在抽屉「排行榜」分组里点「TOP250」，再点「热播」。预期：分别进入 TOP250 面板的「JAVDB 影片 TOP250」和「热播榜单」模式，URL hash 为 `#top250`。
3. **[TOP-03]** 在 `/rankings/top` 页的控制台执行 `location.href = '/plans'`。预期：进入 TOP250 面板。在地址栏直接打开 `/plans` 的检查同「拦截墙改道与播放站」第 2 步。
4. **[TOP-04]** 在通用说明第 5 条所述位置删除榜单缓存库 `javdb_top250_cache`。网页已登录、未配置移动端令牌时打开 TOP250 模式，按通用说明第 4 条看请求。预期：凭据徽章显示「使用 JAVDB 网页登录态」，依次出现 `/rankings/top`、`/rankings/top?page=2` 等请求，最终列出约 250 部。
5. **[TOP-05]** 删除 `javdb_top250_cache`，退出网页登录，点凭据徽章，在「直接粘贴 Token」里粘贴有效的移动端令牌后点「保存 Token 并使用」。预期：面板自动重新加载，网页请求被判定未登录后出现 `jdforrepam.com/api/v1/movies/top` 请求，列表正常显示，徽章显示「移动端 Token 已存」。
6. **[TOP-06]** 删除 `javdb_top250_cache`，网页保持未登录，保存一个无效的移动端令牌。预期：面板提示令牌失效并已清除，徽章回到「使用 JAVDB 网页登录态」。改存有效令牌，断网后切换到一个未加载过的年份。预期：显示「加载失败」，徽章仍显示「移动端 Token 已存」。
7. **[TOP-07]** 在 TOP250 模式快速连续点「全部」「有码」和某个年份。预期：最终列表与高亮按钮一致，面板不会停在「正在加载榜单数据...」。
8. **[TOP-08]** 列表出现后、后台同步进行中，点「热播榜单」或切到「主页」标签，按通用说明第 4 条看请求。预期：`/v4/movies/` 请求停止，整个过程中没有 `/v/` 请求。
9. **[TOP-09]** 找一部已收藏且有个人评分和备注的作品，等它在 TOP250 中同步完成后打开收藏夹。预期：个人评分、备注不变，并带上 TOP250 金标；未收藏的榜单作品不出现在收藏夹。
10. **[TOP-10]** 关闭皮肤后打开 `/rankings/top`。预期：原生页面内容不被修改。
11. **[TOP-11]** 退出网页登录并保留本地有效令牌，拦截移动端 TOP250 请求返回普通 Cloudflare/WAF HTTP 403 HTML 页。预期：`APP_AUTH_KEY` 不被清除且 `gmHttpRawRequest` 的 `anonymous: true` 请求不携带站内 Cookie；只有 HTTP 401 或含显式 JWT 错误 JSON 的 HTTP 403 才清除令牌。另在 TOP250 后台同步已收藏作品详情完成后，检查 `javdb_top250_cache` 仍保留完整 `https://` 地址，而 `movies` 中写回的 `actors[].avatar` 为相对路径。
12. **[TOP-12]** 在 Emby 皮肤榜单面板验证 `#49` 与热播榜登录路径：（a）在 TOP250 或热播榜加载失败/鉴权提示页点击底部切换按钮（`#t250-prompt-playback-btn`、`#t250-switch-pb-btn` 或 `#t250-switch-top-btn`），预期正常切换模式且控制台无 `ReferenceError: switchMode is not defined`；（b）在热播榜模式下，网页 VIP 已登录时可直接从 `/rankings/playback?p=...` 载入，非 VIP 网页会话且已配置有效移动端令牌时向移动端接口携带 `Bearer` 令牌加载，无 VIP 且无令牌收到「请登录帐号」时显示「热播榜单需要登录凭据」提示并提供「重试」「配置移动端 Token」「切换 TOP250 榜单」按钮（不再出现「切换免登录热播榜」），通过 `#t250-auth-badge` 或 `#t250-prompt-login-btn` 保存令牌后自动重载热播榜；（c）在经典暗色（`classic`）、液态毛玻璃（`glass`）、透明材质（`liquid`）三套风格下确认失败提示与按钮文字清晰可读、无遮挡错位。
13. **[TOP-13]** 验证 `#33`、`#34`、`#36`、`#37`、`#50`、`#51` 与 `#54` 边界：（a）`fetchFullTop` 第 1 页命中 `'web'` 缓存且第 2 页返回 `OfficialSessionError` 并且本地有移动端令牌时，观察面板从 `'api'` 第 1 页整体重启加载，不出现 `'web'` 与 `'api'` 混页错位；第 2 页起遭遇瞬态网络/限流失败时，先渲染已抓前缀榜单并展示 `#t250-partial-banner` 与 `#t250-partial-retry-btn`，同时跳过 `syncTop250Details`，点击重试按钮后可完整重抓；第 2 页起遭遇 `JWTVerificationError` 时立即清除 `APP_AUTH_KEY` 并更新凭据徽章；在经典、毛玻璃、液态玻璃三套风格下检查 `#t250-partial-banner` 与按钮清晰可读；（b）`processScoreQueue` 或 `syncTop250Details` 遇 HTTP 429/403 时，确认两者共享 5 分钟 `topSyncCooldown` 同时停机并清空待查评分队列；（c）`loadData` 或 `syncAllTop250` 进行中关闭皮肤触发 `Top250ViewManager.unmount()`，预期 `abortSync` 与 `top250LoadSeq` 立即生效，不向已关闭页面继续写入 DOM；且番号含 `-429`/`-503` 的请求失败不误触发 `embyNetRun` 重试。

### 拦截墙改道与播放站

准备：非会员账号（已登录或未登录），在设置中心「插件管理」开启「绕过JAVDB限制」。

1. **[SITE-01]** 在地址栏依次打开 `/plans?from=top`、`/plans?from=playback`、`/plans?vft=6`。预期：分别被替换为 `/advanced_search?handleTop=1&handleType=all&type_value=&page=1`、`/advanced_search?handlePlayback=1&period=daily`、`/tags?c7=390`；前两个显示 TOP250 面板的 TOP250 与热播模式。每次按后退都回到打开前的页面，不经过 `/plans`。
2. **[SITE-02]** 在地址栏直接打开 `/plans`、`/plans/ypay`。预期：保持原生会员页。分别在 `/rankings/movies` 页和 `/search?q=altx` 页的控制台执行 `location.href = '/plans'`。预期：同样保持会员页。
3. **[SITE-03]** 在 `/search?q=ltx` 页的控制台执行 `location.href = '/plans'`。预期：被替换为 `/tags?c7=390`。
4. **[SITE-04]** 删除 `localStorage` 里所有 `javdb_plugin_` 开头的键，打开 `/plans?from=top`。预期：控制台没有 `ReferenceError`，页面保持会员页。
5. **[SITE-05]** 在「插件管理」关闭「绕过JAVDB限制」后重复第 1 步。预期：三个地址都不跳转。重新开启，用已登录的非会员账号在控制台执行 `localStorage.setItem('javdb_is_vip', '1')` 后重复第 1 步。预期：都不跳转。测试完执行 `localStorage.removeItem('javdb_is_vip')`。
6. **[SITE-06]** 在「插件管理」开启「外部播放站点」，打开一部作品的详情页，点主播放按钮右侧的下拉箭头（提示「选择播放源」）。预期：菜单列出所有启用的播放站，每项右侧的片源检测徽标从加载状态逐个变为 ✓ 或 ✕。在设置中心「外部网站」页切换任一站点的启停开关。预期：详情页播放按钮重建，此前显示 ✓ 的站点立即显示 ✓。
7. **[SITE-07]** 在「外部网站」页的「添加自定义播放站点」填写名称，网址模板填 `javascript:alert(1)//{code}`，点「添加播放站点」（或把这条站点写进备份的 `__config.playSites` 后导入）。预期：详情页菜单里该项的片源检测徽标为 ✕、`data-play-url` 为 `#`；选中它后主按钮的 `href` 也为 `#`，点击都不出现 alert。再添加一个模板为 `https://example.com/s?q={code_upper}` 的站点，选中后点主按钮。预期：新标签页打开的地址里番号为大写。
8. **[SITE-08]** 在「外部网站」页停用一个预设站点后刷新。预期：仍为停用；预设站点行没有「删除」按钮，自定义站点行有。在详情页菜单里点选一个站点（提示「默认播放源已切换为：…」）后刷新。预期：主按钮显示该站点。
9. **[SITE-09]** 在控制台执行 `localStorage.setItem('javdb_play_sites', JSON.stringify([{ id: 'missav', name: 'MissAV', template: 'https://missav.ws/search/{code}', group: '主流', enabled: true }]))` 后刷新详情页。预期：播放菜单里所有预设站点重新出现，「外部网站」页里 MissAV 的模板已变为 `missav.live`。
10. **[SITE-10]** 在「插件管理」关闭「外部播放站点」。预期：有官方播放源的番号只显示一个官方播放按钮，没有下拉箭头；没有官方播放源的番号仍显示外部站点的分体按钮和菜单。
11. **[SITE-11]** 在详情页检查外部播放主按钮 `#emby-play-btn` 与信息站链接的 `rel` 属性；另外在控制台往 `javdb_play_sites` 写入包含 `null`、非字符串模板的混合数组，或导入带全无效站点数组的备份文件。预期：所有站外 `target="_blank"` 链接（含外部 `#emby-play-btn` 与 `buildInfoSitesHtml` 生成链接）均带 `rel="noopener noreferrer"`；畸形配置项被 `sanitizeSiteConfigs` 剔除而不破坏详情页和设置中心渲染，全无效备份数组不会清空本机站点列表，同时 `[SITE-07]` 的 `javascript:` 模板行为保持不变。
12. **[SITE-12]** 验证 `#108`、`#153`、`#154`：（a）以非会员账号访问首页后经站内 SPA 链接或 `onPlansIntentClick` 触发 `/plans`（以及关闭 `reviewListInfinite` 或切换为 VIP 账号后进入 `/plans`），确认通过 `resolvePlansRedirectTarget` 按 `prevHref` 与单次点击意图精准改道且不读滞后 `document.referrer`、点击普通链接后遗留意图被清除、关闭「绕过限制」或 VIP 状态下 `hookNativePage` 与守卫均放行原生会员页；（b）在开启 Jable 探测的详情页检查无片番与热播推荐页/侧栏关联片响应，预期 `evaluateJableHtml` 在三套风格下拉菜单中准确显示 `✕` 而不把空搜索页回显或关联卡片误标为 `✓`。
13. **[SITE-13]** 验证 `#196`、`#217`、`#221`：在详情页触发外部播放站点片源探测尚未完成时立即换页、关闭皮肤或切停播放站点重建下拉菜单，确认 `abortPlaySiteProbes()` 中止在途探测而不往 `siteAvailabilityCache` 写入误判 `false`（且缓存上限为 2000 条）；顶栏同时存在深/浅色主题下拉与其他菜单时，`findUserAccountDropdown` 准确锁定真实账号菜单判定 VIP 徽章而不受主题菜单干扰。
14. **[SITE-14]** 验证 FC2 专属信息站点 `FC2CMADB`：在 FC2 详情页（如 `FC2-1234567` 或 `FC2-PPV-1234567`）确认番号后出现 `FC2CMADB` 图标且链接为 `https://fc2cmadb.com/articles/{fc2_id}`（带 `target="_blank"` 与 `rel="noopener noreferrer"`）；在非 FC2 详情页（如 `MIDE-302`）确认完全不出现 `FC2CMADB`；在设置中心「外部网站 → 番号信息站点」确认显示「仅 FC2」标签且可排序与开关；删除 `localStorage.javdb_info_sites` 中 `fc2cmadb` 的 `fc2Only` 字段并刷新后，确认自动补回且非 FC2 页仍不展示。

### Rails 会话、登出与 CSRF/Referer

1. **[RAILS-01]** 退出登录后打开 `/login`。预期：页面上没有 `#emby-topbar`、`#javdb-emby-toggle`，控制台没有 `[JAVDB→Emby]` 日志；填写账号、密码、验证码提交后进入已登录页面，不回到 `/login`。打开 `/users/sign_up`、`/users/password/new`。预期：同样没有脚本元素。
2. **[RAILS-02]** 在列表页控制台执行 `document.querySelector('meta[name="referrer"]')` 和 `[...document.images].filter(i => i.getAttribute('referrerpolicy') !== 'no-referrer').length`。预期：分别是 `null` 和 0；Network 面板中封面请求的请求头没有 `Referer`。
3. **[RAILS-03]** 在列表页滚动触发无限加载。预期：新卡片的 `img` 同样带 `referrerpolicy="no-referrer"`。
4. **[RAILS-04]** 在详情页做一次想看或看过标记，按通用说明第 4 条看请求。预期：对应的 POST 请求带同源 `Origin` 和 `Referer`，返回成功。
5. **[RAILS-05]** 打开抽屉，检查登出项。预期：带 `data-method="delete"`、`data-confirm`、`rel="nofollow"` 和 `emby-logout-action` 类。点击并确认。预期：Network 面板出现 `POST /logout`；刷新页面、关闭再开启皮肤后都是未登录；脚本管理器存储页里 `SECRET_GM_PREFIX` 加 `APP_AUTH_KEY` 的值为空。
6. **[RAILS-06]** 重新登录后在控制台执行 `document.querySelectorAll('nav.navbar a[data-method="delete"]').forEach(a => a.remove())`，再点抽屉登出。预期：只弹一次确认，Network 面板出现带 `_method=delete` 和 `authenticity_token` 的 `POST /logout`，退出生效。
7. **[RAILS-07]** 重新登录后，在详情页对已标记想看的作品点击激活的想看圆钮。预期：不弹确认框，标记被取消；如果页面没有整页刷新，原生「刪除」链接上的 `data-confirm` 属性仍在。
8. **[RAILS-08]** 打开「手气不错」「TOP250」「收藏夹」（含共演折叠徽章与详情演员 chip）并滚动触发 `InfiniteScrollManager` 无限加载，再执行 `[...document.images].filter(i => i.src && i.getAttribute('referrerpolicy') !== 'no-referrer' && !i.closest('#rucaptcha') && !i.classList.contains('rucaptcha-image'))`。预期：所有动态创建与渲染的封面和演员头像 `<img>` 均在加载前即带 `referrerpolicy="no-referrer"`，返回列表为空（或仅限页面原生非内容图），对应请求头不含 `Referer`。
9. **[RAILS-09]** 验证 `#38`、`#39`、`#56`、`#67`、`#83`：（a）在无 `nav.navbar` 登出链接且移除 `meta[name="csrf-token"]` 的情况下点抽屉登出并确认，预期提示无法退出且不清空本地已存移动端 Token 与 `jb_saved_username`；（b）移除上述节点保留正常表单后或分别用 `/sign_out`、英文登出文本验证登出流程正常提交 DELETE；（c）关闭皮肤或经开启态 SPA 导航进入 `/login` / `/users/sign_up` / `/users/password`，验证原生 `img` 的 `referrerpolicy` 通过 `data-emby-no-ref` / `data-emby-orig-ref` 完整还原，开启态切入鉴权路由时自动刷新并交回入口守卫（分别在 classic、glass、liquid 三套风格抽屉验证 UI 完整）。

### LTX 专区

准备：在设置中心「插件管理」开启「LTX 影片专区与角标」「首页 LTX 破解推荐滑轨」。清空索引的方法：在脚本管理器存储页和页面 `localStorage` 里删除 `LtxIndexManager` 的 `INDEX_KEY` 对应项。请求按通用说明第 4 条查看。

1. **[LTX-01]** 清空索引，先打开请求记录再打开首页。预期：立即出现 `/tags?c7=390&page=1` 请求，返回后 LTX 滑轨出现在每周推荐下方；之后 `page=2`、`page=3` 依次请求，间隔约 350ms；全程没有 `/v/` 请求。
2. **[LTX-02]** 再次清空索引后直接打开搜索页。预期：约 1.5 秒后才出现第 1 页请求。
3. **[LTX-03]** 索引建好后 6 小时内刷新首页或在站内换页。预期：没有 `/tags` 请求。在脚本管理器存储页把索引的 `ts` 改为 7 小时前再刷新。预期：只请求 `page=1`（有新片时多几页，不超过 15 页），滑轨收录数不减少。
4. **[LTX-04]** 点击滑轨标题栏的刷新按钮并连点几次。预期：图标进入加载态，只有一轮请求；完成后提示「✦ LTX 破解名单已刷新（共收录 N 部）」，滑轨滚回最左。
5. **[LTX-05]** 已有索引时退出登录，把索引的 `ts` 改为 7 小时前，刷新首页。预期：出现一次被重定向到登录页的 `/tags` 请求；之后 15 分钟内站内换页或刷新页面都不再请求。点击滑轨刷新按钮。预期：提示「请先登录 JAVDB 账号或开启 VIP 破解后再刷新 LTX 名单」。
6. **[LTX-06]** 在「插件管理」关闭「LTX 破解页内筛选」（`ltxInPageFilter`），点击首页筛选栏的原生「LTX破解」按钮。预期：正常跳转到 `/?vft=6`，由服务端按账号权益响应（不依赖「绕过JAVDB限制」开关）。
7. **[LTX-07]** 开启「LTX 破解页内筛选」与「LTX 影片专区与角标」后回首页点击「LTX破解」。预期：页面不跳转，非 LTX 卡片隐藏，提示「已开启 LTX 筛选（当前页匹配 N 部）· 再次点击恢复」，按钮高亮。再点一次。预期：全部恢复，提示「已取消 LTX 筛选，显示全部影片」。按住 Shift 点击。预期：前往 `/tags?c7=390`。
8. **[LTX-08]** 切换到瀑布流布局后重复第 7 步。预期：筛选后卡片紧密排列，没有空洞；取消后布局恢复。
9. **[LTX-09]** 打开收藏夹，点击工具栏「LTX 破解」。预期：只剩 LTX 作品；回到首页时首页筛选状态不变；从收藏夹点进详情页再返回，收藏夹的 LTX 筛选仍生效。
10. **[LTX-10]** 打开 `/tags?c7=390`。预期：卡片的「✦ LTX」角标排在其他标签最前；索引未过期时没有额外的 `/tags` 请求。
11. **[LTX-11]** 折叠滑轨后刷新。预期：仍为折叠。点击「外部LTX资源库」。预期：新标签页打开 `https://ltxlib.dpdns.org/`。观察滑轨封面。预期：显示封套右半的正面封面（女优与片名），不是中间的书脊。
12. **[LTX-12]** 开启「JAVDB 无水印封面」后访问 `/tags?c7=390` 第 1 页，再回首页刷新。预期：滑轨封面正常加载，不是破图。
13. **[LTX-13]** 「番号信息站点」开启时，在详情页点击番号旁的 LTXlib 图标。预期：打开 `https://ltxlib.dpdns.org/?q=` 加当前番号。
14. **[LTX-14]** 在首页按通用说明第 3 条关闭皮肤。预期：LTX 滑轨消失。
15. **[LTX-15]** 模拟 `/tags?c7=390` 第 2 页起返回 HTTP 429/403 或网络失败：首次建库不完整时，确认索引仍保持 `ts = 0`（下次可继续补全）并写入冷却时间戳（`jhs_ltx_rate_limit_at` / `jhs_ltx_last_fail_at`），冷却窗口内刷新不重发请求；已有超过百部的完整索引时，强制刷新（`.jhs-ltx-refresh-btn`）返回少于原数 50% 的残缺结果时，预期保留既有索引不被截断覆盖。
16. **[LTX-16]** 验证 `#130`、`#131`、`#133`、`#134`、`#171`：（a）在首页点击「LTX破解」开启页内过滤（`.movie-list.jhs-ltx-only`）后经 SPA 链接切到下一页/分类页再切回，确认 `resetFilter` 清除了过滤态与按钮选中态；（b）在设置「插件管理」关闭 `ltxFeature`（随后再开启），确认收藏夹工具栏 `#efav-ltx-btn` 同步隐藏并复位 `state.ltxOnly`、原生筛选按钮不标选中、已排队的 `idleTimer` / `sync` 均不触发 `/tags` 请求；（c）打开非 LTX 索引收录的作品（但磁力列表含「无码破解」字样或标题含 `ltx` 子串）的详情页，确认不误高亮且不渲染 `.jhs-ltx-magnet-badge`。
17. **[LTX-17]** 验证 `#139` 与 `#140`：（a）在首页开启页内筛选后打开设置中心「插件管理」关闭「LTX 破解页内筛选」（保持「LTX 影片专区与角标」开启），确认列表页 `.jhs-ltx-only` 过滤态立即解除、瀑布流恢复，且再次点击原生「LTX破解」直接放行跳转；（b）在已有旧 LTX 索引（且旧 ID 距今超过 15 页）的情况下触发增量同步，确认翻满 15 页上限仍未命中旧索引时保留旧 `ts` 不推进并写入 `needsFull: true` 与冷却窗；清除冷却后再次触发同步，确认走全量分支补齐中间缺口并把 `needsFull` 复位为 `false`、`ts` 更新为当前时间，全量拉取期间不把已有收录数清零。
18. **[LTX-18]** 打开 `DVRT-082` 等第 2～60 页近期 LTX 作品与超 60 页历史 LTX 作品的详情页，再到收藏夹点击「LTX 破解」筛选。预期：（a）详情页 `LTX破解`（`/tags?c7=390`）类别高亮 `.jhs-ltx-cat` 并顺路写入本地索引与收藏库 `movies.categories`；（b）仅明确携带独立 `LTX` 词元（如 `DVRT-082 LTX`）的磁链行显示 `.jhs-ltx-magnet` 与 `.jhs-ltx-magnet-badge`，普通高清磁链不误标，重复触发详情页增强不重复插入徽章；（c）收藏夹点击「LTX 破解」能筛出 `DVRT-082` 及全部带 `c7=390` 标签的老片并显示 `✦ LTX` 角标；（d）常规 6 小时巡检覆盖近期前 6 页以上、全量刷新后不丢失此前收获的超 60 页老片条目；（e）同时保持 `[LTX-16]`（c）不回归（非 LTX 作品的普通「无码破解」磁链或 `altx` 子串仍不误标）。

## 四、皮肤生命周期与原生页面

### SPA 路由与皮肤生命周期

1. **[ROUTE-01]** 同「首次运行零侵入与搜索框防误填」第 1 步。
2. **[ROUTE-02]** 分别在主页、列表页、详情页开启皮肤，再按通用说明第 3 条关闭皮肤，每次关闭后在控制台执行 `['emby-topbar','emby-drawer','jhs-settings-mask','emby-search-modal','emby-backtop','emby-detail-root','emby-favorites-panel','emby-font-pre1','emby-font-pre2','emby-font-mi','emby-font-mso'].filter(id => document.getElementById(id))`。预期：第 3 条的检查都通过，命令返回空数组，原生导航栏、网格列数、`<html>` 状态类与 CSS 自定义属性、下载按钮恢复原样。（已知运行时关闭例外：#72 —— 关闭前已由 `InfiniteScrollManager` 追加进原生 `.movie-list` 的跨页卡片及替换后的分页条保持留在页面至刷新或换页，关闭时仅停止后续加载）
3. **[ROUTE-03]** 连续开关皮肤五次，最后保持开启。预期：`document.querySelectorAll('#emby-topbar').length` 和 `document.querySelectorAll('#emby-backtop').length` 都是 1；搜索弹窗和设置中心打开后都能按 Esc 关闭。
4. **[ROUTE-04]** 在详情页点开剧照（地址栏出现以 `#gallery-` 开头的 hash）再关闭；在主页切到「收藏夹」再切回「主页」。预期：点开和关闭剧照时页面不重建，滚动位置不变；切换标签时地址栏 hash 随之变化，页面不整体重建。
5. **[ROUTE-05]** 在列表页之间点站内链接导航，再用浏览器后退、前进。预期：新页面的卡片都经过皮肤处理，演员页出现「去收藏夹筛选」按钮，上一页的悬停大图和底部加载提示没有残留。
6. **[ROUTE-06]** 在详情页打开原生「看過」下拉或「存入清單」模态，再关闭。预期：模态打开时皮肤顶栏和左下角皮肤开关隐藏，模态可以正常操作；关闭后两者恢复显示。
7. **[ROUTE-07]** 关闭皮肤后进入详情页与列表页（不触发运行时关闭例外）。预期：页面完全保持原生结构，除左下角 `#javdb-emby-toggle` 外无任何皮肤 DOM、`#emby-font-*` 字体节点、`.jhs-verify-btn`、`ReviewListInfiniteManager` 评论/清单展开、`tryAgeGate`/`sanitizeSearchInputs`/`ensureImageNoReferrer`/`autoBlockJavdbTranslate` 改动与 `showToast` 浮层提示；`/plans` 与排行榜链接不做拦截改道，后台采集与同步仅静默写库。
8. **[ROUTE-08]** 直接打开 `/rankings/movies#top250`。预期：地址栏的 `#top250` 被清掉，页面停在原生排行榜，不进入 TOP250 面板。
9. **[ROUTE-09]** 验证 P1 生命周期与关闭态边界（`#35, #52, #53, #65, #68, #69, #74, #75, #76, #103, #109, #132, #135, #136, #137, #138, #155, #167, #170`）：（a）关闭态按通用说明第 2 条访问首页、分类页、LTX 标签页、演员页及详情页，确认零原生 DOM 修改、零字体与样式注入、零 `LtxIndexManager`/`ReviewListInfiniteManager` 请求与点击拦截、`attachCard3D`/`showToast` 不触发；（b）开启皮肤打开评论/相关清单展开、Whatslink 验车弹窗、详情页短视频预览浮窗、LTX 滑轨与筛选（含停用 `ltxFeature` 后立即重排瀑布流）以及无限加载后，分别执行站内换页与点击左下角开关关闭皮肤：确认 `clearDelayedSkinTimers`、`ReviewListInfiniteManager.teardown`、`LtxViewManager.teardown`、`WhatslinkVerifier.close`、`DetailVideoPreview.destroy`、`InfiniteScrollManager.stop` 立即生效，无残留节点与 `<html>` 状态类/风格类，在 `classic`/`glass`/`liquid` 与 `grid`/`masonry`/`dynamic-focus` 组合下布局还原正确。
10. **[ROUTE-10]** 验证 `#215`、`#228`、`#216`、`#192`：开启皮肤在详情页展开原生「短評/清單」并开启「状态快捷标记和预览图」或关闭皮肤后检查：（a）关闭皮肤触发 `teardownFancyboxGuard` 解除 `fbCaptureScroll` 监听，并经 `ReviewListInfiniteManager.teardown` 完整复原原生 `.review-list` 节点与原激活标签页；（b）打开详情页后切回非详情页关闭 `.efav-tabs-hide`，顶栏标签与主图列表正常恢复；`switchTab` 与 `normalizeRankingHash` 不丢失浏览器 `history.state`；（c）在设置中心点「恢复默认设置」，确认清空全部 `SET_KEYS` 并通知随机背景与备注组件重置。
11. **[ROUTE-11]** 在详情页点击「存入清單」（`#modal-save-list`）或「看過」/短评规则弹窗后向下滚动至磁链区域。预期：原生 `div.video-meta-panel.emby-hide-soft` 的计算样式始终为 `visibility: hidden`、`pointer-events: none`，页面左侧不出现被压窄的原生元数据或「播放中字正片」错位覆盖；同时打开的 `#modal-save-list` 或 `.emby-hide-soft` 内部激活态的 `.modal.is-active` / `.dropdown.is-active .dropdown-menu` 保持 `visibility: visible` 且可正常交互；在经典、毛玻璃、液态玻璃三套风格与四种封面模式下均正常。
12. **[ROUTE-12]** 验证「列表卡片新标签页打开」（`listOpenNewTab`）：（a）默认关闭时，首页/演员页/无限加载/收藏夹/TOP250/手气不错/LTX 滑轨/详情相关行卡片链接保持原生 `target` 与 `rel` 且无 `data-emby-newtab`；（b）在设置中心「插件管理」开启后，上述全部列表卡片链接带 `target="_blank"`、`rel="noopener"` 且不含 `noreferrer`；点击打开新标签后，原页面保留已加载页数与滚动位置；（c）关闭该开关或关闭皮肤后，全部被接管链接的 `target`/`rel` 无损还原并清除 `data-emby-newtab` 标记，且原本自带 `target="_blank"` 的链接不被误删。
13. **[ROUTE-13]** 验证「无限加载同标签页返回原地恢复」（`InfiniteScrollSnapshot`）：（a）保持 `infiniteScroll` 开启、`listOpenNewTab` 关闭，在首页或演员页滚到底部加载 2～3 页后记录已加载卡片数与点击的目标卡片，同标签页点进详情页再点击浏览器「返回」：预期 Network 无已加载页的重复 GET，列表卡片总数与分页条完整还原且无重复卡片，视口精准回到原点击卡片位置；继续向下滚动可正常拉取下一页（不跳回第 2 页）；（b）返回后再次同标签页点进另一部影片再返回，仍能还原最新进度与位置；（c）在已加载多页状态下执行刷新（F5）或正向点击新导航进入该页：预期旧快照被清除，列表回到服务端第 1 页；（d）在经典/毛玻璃/液态玻璃 × 标准网格/瀑布流/动态聚焦下均正常恢复，且开启无水印封面与已入清单角标时无 `blob:` 破图；（e）向 `sessionStorage` 对应 `jhs_inf_snap_v1_*` 注入含 `<script>`、`onerror`、`javascript:` 的测试节点后触发返回：预期危险标签与属性全部被剔除、不执行脚本；（f）关闭皮肤后确认 `history.scrollRestoration` 为 `'auto'` 且监听与提示节点清理干净。

### DOM 观察器与递归守卫

1. **[MO-01]** 保持「无限加载」插件开启，在主页一直向下滚动，加载五六页。预期：新加载的卡片都带皮肤样式（卡牌高光、悬停大图）；开发者工具的 Performance 录制里没有持续不断的长任务。
2. **[MO-02]** 反复打开、关闭设置中心和搜索弹窗，并在卡片上悬停弹出悬停大图。预期：页面网格不闪烁、不重排，控制台没有「增量重建异常」报错。
3. **[MO-03]** 打开一部详情页，在原生按钮区点「想看」，再点皮肤操作栏里的想看圆形按钮取消。预期：圆形按钮的图标和激活状态跟随原生状态变化，页面不卡顿。
4. **[MO-04]** 在详情页打开剧照灯箱，左右切换几张后关闭。预期：详情页布局完整，预览区仍在原位，没有被重建丢失。
5. **[MO-05]** 关闭皮肤后在原生列表页滚动并翻页。预期：页面保持原生结构，没有皮肤结构被重建，图片正常加载。
6. **[MO-06]** 验证 `#218`、`#193`、`#197`：列表页插入皮肤内部弹窗或卡片内注入控件时，`observeMutations` 不向皮肤内重复触发 `sanitizeSearchInputs`；无自定义备注且非演员/片商/系列页时 `ensureDetailFilterBtn` 不重复遍历注入；`mousemove` 悬浮卡片时不触发同步强制回流（布局读取收拢进帧回调 `_onDfMouseMove`）。

### 首次运行零侵入与搜索框防误填

1. **[INIT-01]** 在开发者工具 Application → Local Storage 里删掉 `STORAGE_KEY` 常量对应的皮肤开关键（键名在主脚本里搜 `const STORAGE_KEY` 查看），然后刷新首页。预期：页面保持原生样式，只多出左下角一个带 JAVDB 标志的圆形按钮，控制台没有报错；约 0.7 秒后按钮右侧出现「Emby 皮肤：关（左键开启）· v」加版本号的提示，约 4.5 秒后消失；控制台里 `document.documentElement.classList.contains('emby-skin')` 为 `false`，`#javdb-emby-skin`、`#emby-topbar`、`#emby-search-modal` 都不存在。
2. **[INIT-02]** 接上一步，左键点按钮。预期：皮肤开启，按钮变成字母「J」，该键的值为 `'1'`，刷新后保持开启。再左键点一次关闭皮肤。预期：键值为 `'0'`，通用说明第 3 条的检查都通过，刷新后保持关闭。
3. **[INIT-03]** 皮肤关闭时右键点按钮。预期：皮肤开启，并弹出「视觉风格已切换为：」加下一套风格名的提示，风格按 EMBY 经典、毛玻璃、液态玻璃依次轮换。
4. **[INIT-04]** 打开 `/login`，皮肤开、关各试一次。预期：没有 `#javdb-emby-toggle`，也没有 `#javdb-emby-toggle-css`。
5. **[INIT-05]** 皮肤关闭时打开一个影片详情页，在页面空白处按 `/`。预期：页面是原生样式，`<html>` 没有 `emby-skin` 类，`#emby-detail-root` 不存在，不出现搜索弹窗。
6. **[INIT-06]** 皮肤开启时打开首页，在控制台查看 `document.querySelector('#search-bar-container .search-input input')`。预期：`type` 为 `search`，带 `role="searchbox"`、`data-1p-ignore="true"`、`data-lpignore="true"`、`data-bwignore="true"`、`data-form-type="other"`；`#search-bar-container .search-image input[type="file"]` 仍然存在。
7. **[INIT-07]** 在 Chrome 里保存过 JAVDB 账号，皮肤开启时依次聚焦以下搜索框：收藏夹工具栏的「搜索番号 / 标题…」框；收藏夹点「筛选」后维度里的搜索框；详情页点「编辑演员」后的女优搜索框；设置中心「元数据纠错管理」里的「搜索已修正番号或作品标题...」框；顶栏搜索按钮打开的搜索弹窗里的搜索框。预期：都不回填账号，也不弹出凭据下拉。
8. **[INIT-08]** 刷新首页后打开收藏夹，在搜索框为空、页面不是 `/search` 的情况下，在控制台给收藏夹工具栏搜索框 `.efav-toolbar input[name="fav_search"]` 赋值 `'x'`，再点击它。预期：值被清空。之后手动输入几个字，点到别处再点回来。预期：输入保留。
9. **[INIT-09]** 打开 `/search?q=abc`，皮肤开、关各试一次。预期：原生搜索框里保留 `abc`。
10. **[INIT-10]** 皮肤开启时在收藏夹搜索框输入关键词，点开一部作品进入详情页，再用浏览器后退返回收藏夹。预期：搜索框仍是这个关键词，列表按它过滤。
11. **[INIT-11]** 在设置中心「云端备份 (WebDAV/Git)」填好 WebDAV 密码和 Git 访问令牌，关闭设置中心，然后在搜索弹窗里提交一次搜索。预期：不弹「保存密码」；跳转后重新打开设置中心，两个框显示为圆点，并回填了已保存的值。
12. **[INIT-12]** 打开搜索弹窗，在控制台执行 `document.querySelectorAll('#emby-search-modal [id]:not([id$="--emby-modal"])').length`。预期：结果为 `0`，`#emby-search-modal label[for]` 的 `for` 也都以 `--emby-modal` 结尾。点弹窗里的以图搜按钮（`.search-image button`）。预期：弹出文件选择，选一张图后提交以图搜。

### 年龄弹窗

1. **[AGE-01]** 在隐身窗口打开 JAVDB 首页，点皮肤开关 `#javdb-emby-toggle` 开启皮肤。打开开发者工具的 Network 面板，在控制台用一条命令执行 `document.cookie = 'over18=; max-age=0; path=/'; location.reload()`。预期：年龄模态层不出现或出现后立即消失，页面可以滚动，地址栏没有跳到 `/over18`，Network 里没有 `/over18?respond=1` 请求。
2. **[AGE-02]** 接上一步，在开发者工具 Application → Cookies 查看当前主机。预期：有 `over18=1`，Path 为 `/`，过期时间约在 10 年后。再刷新一次。预期：Network 里首页文档的响应 HTML 不含 `over18-modal`。
3. **[AGE-03]** 点首页标签栏的「TOP250」，再点「热播榜单」。预期：榜单正常渲染，不打开新标签，地址不跳到任何 `/v/` 详情页。
4. **[AGE-04]** 在控制台用一条命令执行 `document.documentElement.classList.add('is-clipped'); document.body.insertAdjacentHTML('beforeend', '<div class="modal is-active"><a href="/over18?respond=1">x</a></div>')`。预期：插入的模态层随即被移除，`<html>` 上不再有 `is-clipped`，页面不跳转。
5. **[AGE-05]** 用同样方式插入 `<div class="modal is-active over18-modal"></div>`。预期：它被移除。
6. **[AGE-06]** 在控制台插入一个不含 `/over18` 链接的 `<div class="modal is-active"></div>`，再在 `body` 末尾插入一个不在 `.modal` 内的 `<a href="/over18">x</a>`。预期：两者都保留在页面上。
7. **[AGE-07]** 在新的隐身窗口直接访问 `/login`。预期：页面上没有 `#javdb-emby-toggle`，Application → Cookies 里没有 `over18=1`；如果服务端在这一页输出了年龄模态层，它保持原样。

### 官方 App 推广条拦截

1. **[ADS-01]** 皮肤关闭时打开会出现官方 App 推广条的页面（首页或列表页，窄窗口下更容易出现），然后点左下角皮肤开关 `#javdb-emby-toggle` 开启皮肤。预期：推广条消失，`#javdb-emby-toggle` 可以点击。
2. **[ADS-02]** 在列表页控制台执行 `document.body.insertAdjacentHTML('beforeend', '<div id="t-app" style="position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#333;color:#fff"><div>官方 App 標籤追蹤、內建磁鏈搜尋 <a href="https://jav.app/">下載 App</a></div><button>×</button></div>')`。预期：约 0.5 秒内外层 `#t-app` 整体消失，`document.getElementById('t-app').classList.contains('emby-hide-ad')` 为 `true`，底部不残留空白横条。
3. **[ADS-03]** 在 `body` 末尾插入 `<div id="t-one">官方 App 使用说明</div>` 和 `<div id="t-link"><a href="https://jav.app/">链接</a></div>`，等待 1 秒。预期：两者都可见，都不带 `.emby-hide-ad`。
4. **[ADS-04]** 执行 `document.body.insertAdjacentHTML('beforeend', '<div id="t-long">官方 App 下載 App ' + 'x'.repeat(300) + '</div>')`，等待 1 秒。预期：`#t-long` 可见，不带 `.emby-hide-ad`。
5. **[ADS-05]** 把 `<div class="t-in">官方 App 下載 App</div>` 分别插入第一个 `.movie-list` 和 `#emby-topbar`，再在 `body` 末尾插入一个空 `div` 触发扫描，等待 1 秒。预期：`document.querySelectorAll('.t-in.emby-hide-ad').length` 为 0。
6. **[ADS-06]** 在首页、列表页、详情页（切换磁鏈、短評标签）各浏览一会儿，然后执行 `document.querySelectorAll('main.emby-hide-ad, header.emby-hide-ad, .movie-list.emby-hide-ad, .video-detail.emby-hide-ad, #footer.emby-hide-ad, #javdb-emby-toggle.emby-hide-ad, .emby-hide-ad main, .emby-hide-ad .movie-list').length`。预期：结果为 0。
7. **[ADS-07]** 通过站内链接切换到另一个列表页（不刷新页面），立即重复第 2 步的插入。预期：测试推广条随即消失，并带 `.emby-hide-ad`。
8. **[ADS-08]** 先删除页面上已有的 `#t-app`，关闭皮肤后重复第 2 步的插入，等待 1 秒。预期：测试推广条保持可见，不带 `.emby-hide-ad`，没有内联 `display:none`。
9. **[ADS-09]** 删除 `#t-app` 后开启皮肤，完成第 2 步，再关闭皮肤。预期：`#t-app` 恢复显示，不再带 `.emby-hide-ad`，`style.display` 为空。
10. **[ADS-10]** 验证 `#150`、`#151`、`#66`：（a）在列表页控制台向 `body` 末尾分别插入 `<div id="t-head" class="head-banner">head</div>`、`<div id="t-emoji" class="emoji-bar">emoji</div>`、`<div id="t-tue" class="tuesday-tag">tue</div>` 与 `<div id="t-real-ad" class="box ad-banner-top">ad</div>`，等待 0.5 秒后检查计算样式：`#t-head`、`#t-emoji`、`#t-tue` 均保持可见且不带 `.emby-hide-ad`，`#t-real-ad` 被隐藏；（b）向皮肤弹层（如 `#emby-hd-trailer-modal` 或 `#jdbe-preview-modal`）内部注入含「官方 App 下載 App」的测试子节点，确认受 `SKIN_CHROME_SEL` 同源保护不被隐藏；（c）开启无限滚动加载多页并录制 Performance，确认增量变更只扫描新增节点且不再反复触发全页 `div` 文本扫描长任务，同时延迟插入 `body` 的官方 App 推广条仍在 0.5 秒内被局部扫描拦截。

### 安全 DOM 插入

1. **[DOM-01]** 打开首页 `/`。预期：控制台没有 `NotFoundError`；`document.querySelectorAll('.emby-home-tabs').length` 为 1；标签栏位于每週推薦标题、推荐横栏、原生分类栏中最靠上那个的正上方，并且和主列表是同一个父容器的直接子节点；按钮依次为主页、手气不错、收藏夹、预览画廊、TOP250。
2. **[DOM-02]** 在设置里关闭「主页显示「手气不错」入口」后刷新首页。预期：标签栏只剩四个按钮，其余位置不变。
3. **[DOM-03]** 在首页悬停任意卡片。预期：卡片倾斜并出现高光，在封面上停留时弹出 `#emby-df-preview` 大图；主列表里每个 `.item` 都带 `data-grid-done="1"`。
4. **[DOM-04]** 在控制台模拟多一层嵌套：`const w=document.querySelector('.main-tabs-wrap'); const d=document.createElement('div'); w.before(d); d.appendChild(w); document.querySelector('.emby-home-tabs').remove();`，再把光标移到顶栏 LOGO，从展开的视图按钮里点 TOP250。预期：控制台没有 DOM 异常；TOP250 面板正常显示；新建的 `.emby-home-tabs` 是主列表父容器的直接子节点，没有进入新包装层内部。
5. **[DOM-05]** 打开影片详情页，从顶栏 LOGO 的视图按钮切到收藏夹。预期：控制台没有异常，收藏夹面板正常显示。
6. **[DOM-06]** 在首页切到收藏夹，再切回主页，滚动到底触发无限滚动。预期：新一页卡片只追加到主列表，不进入收藏夹面板或推荐横栏；控制台没有 `SyntaxError`。
7. **[DOM-07]** 在首页切到收藏夹视图。预期：原生 `.main-tabs-wrap`、`.tabs`、`.toolbar`、主列表和分页都被隐藏，收藏夹面板内部的标签与工具栏正常显示。

### 多语言页面解析

1. **[I18N-01]** 繁中界面下打开一部有导演、片商、系列的详情页。预期：hero 区显示番号、日期、时长、导演、片商、系列、JAVDB 评分（分值与人数）、类别 chip 和演员头像；导演、片商、系列、类别 chip 分别链到 `/directors/`、`/makers/`、`/series/`、`/tags`。
2. **[I18N-02]** 用 JAVDB 导航栏把界面切到 English，刷新同一详情页；有简中或日文镜像时也各检查一遍。预期：第 1 步的字段全部仍在，评分人数与繁中一致。
3. **[I18N-03]** 在详情页滚动到底，等推荐区加载，再上下滚动几次；英文界面重复一次。预期：「TA(們)還出演過」「你可能也喜歡」各出现一行且不重复，原生推荐区不可见。
4. **[I18N-04]** 在繁中和英文界面分别打开一部未标记的作品，点想看后刷新。预期：打开时想看、看过、存入清单三个圆按钮都在；刷新后想看按钮呈已标记态。
5. **[I18N-05]** 英文界面下打开一部已在收藏夹、本地有导演和演员数据的作品详情页，再到收藏夹查看该作品。预期：导演、片商、演员没有被清空，本地标记不变。
6. **[I18N-06]** 同「筛选浮窗」第 9 步。
7. **[I18N-07]** 在繁中和英文界面分别从收藏夹同步清单。预期：各清单的影片数与 JAVDB 清单索引页的「N 部影片」或「N videos」一致。
8. **[I18N-08]** 英文界面下打开皮肤左侧抽屉的账户菜单。预期：菜单列出用户条目，Sign out 项带 `emby-logout-action` 类。
9. **[I18N-09]** 验证 `#85` 与 `#97`：（a）打开一部无评分（如「暫無評分」）以及一部含非 `.ranking-tags a.tags` 结构金标链接的详情页，确认 hero 区与紧凑条均不显示 0 星 / `0.00分`，收藏夹排序中未解析评分排在末尾，且被动采集与 hero 区识别到同一组金标；（b）在含同行标签前缀（含日文 `メーカー` / `スタジオ` / `品番`）的片商页与含激活态标记文案的详情页验证 `extractMakerNames` 与 `detectActiveReviewText` 识别一致。

## 五、界面与布局

### 视觉风格与液态玻璃

1. **[STYLE-01]** 在设置中心「外观与显示」把「视觉风格」设为「液态玻璃」。预期：顶栏、抽屉、设置窗边缘可见折射，中央背景基本清晰；控制台执行 `document.getElementById('emby-topbar').style.backdropFilter`，结果包含 `url(#lg-`；执行 `getComputedStyle(document.getElementById('emby-topbar')).contain`，结果为 `none`。
2. **[STYLE-02]** 液态玻璃下，在主页或列表页快速上下滚动后停下。预期：滚动时顶栏透镜里的海报随页面移动，没有停住的旧画面；停下后第 1 步的 `backdropFilter` 结果里 `saturate` 为 `1.08`。
3. **[STYLE-03]** 液态玻璃下，把「封面展现方式」设为「完整全封面」，打开详情页向下滚动，直到出现紧凑条。预期：紧凑条透镜里的画面同样随滚动更新。
4. **[STYLE-04]** 液态玻璃下，把「液态折射强度」从 0% 拖到 50%、100%，再刷新页面。预期：边缘折射强度随之变化，即使相邻档位因取整或尺寸限幅而相同也不要误判为无响应；100% 时小按钮边缘没有被拉伸、露底；刷新后滑块保持原值。0%、50%、100% 的基础位移数值见 [liquid-glass.md](../design/liquid-glass.md#三参数与旧值契约) 的参数项，并在本节 STYLE-10 检查实际输出。
5. **[STYLE-05]** 液态玻璃下，依次打开快捷设置浮层（悬停顶栏齿轮）、收藏夹的筛选浮窗（`.efav-modal`）和详情页的播放菜单，并把它们移到浅色海报上方。预期：展开后这些元素的内联 `backdrop-filter` 都包含 `url(#lg-`，文字仍然可读。
6. **[STYLE-06]** 从液态玻璃依次切到「毛玻璃」和「EMBY 经典」。预期：每次切换出现约 1 秒的暗色遮罩后淡出，遮罩期间仍能点击页面；切换后 `document.querySelectorAll('filter[id^="lg-"]').length` 为 0，第 1 步的 `backdropFilter` 结果为空字符串。
7. **[STYLE-07]** 液态玻璃下按通用说明第 3 条关闭皮肤，再重新开启。预期：关闭后第 3 条的检查都通过，页面上没有 `lg-` 开头的滤镜；重新开启后恢复液态玻璃。
8. **[STYLE-08]** 在左下角皮肤开关上反复右键。预期：风格按 EMBY 经典、毛玻璃、液态玻璃的顺序循环，每次弹出「视觉风格已切换为：…」的提示。
9. **[STYLE-09]** 打开有外部播放站按钮的详情页。预期：播放按钮显示站点 logo 的主色，控制台没有 `SecurityError` 或 tainted canvas 报错。
10. **[STYLE-10]** **固定几何采样与强度数值**：用临时调试副本、断点或断点日志检查固定尺寸的宿主，奇数采样中心 RGBA 应为 `(128,128,0,255)`，左右直边中点的 R 分别大于和小于 128，G/B/A 不串位、Alpha 全为 255。对照 `liquid-glass.md` 的公式读取 0%、50%、100% 时的 `feDisp.scale`，再验证极小尺寸和 `W/H<=10`。预期：结果符合实际圆角、方向和限制，而不是只要出现 `lg-*` 就判通过；不在仓库保留测试脚本。
11. **[STYLE-11]** **真实嵌套**：在液态玻璃下打开「收藏的清单」浏览器，检查 `.efav-modal` 与内部 `.efav-lists-menu` 的内联 `backdrop-filter` 及 `svg:has(filter[id^="lg-"])`。预期：父子目标不会为同一视觉层各建折射实例，被排除的内层计算后为 `backdrop-filter:none`，透出的是页面而不是父层本身。
12. **[STYLE-12]** **长会话资源**：保持液态风格不切主题，连续创建并等待消失若干 toast，再反复开关收藏夹筛选弹窗或云端备份列表。记录每个宿主移除前后的 `filter[id^="lg-"]` 数量，临时调试副本可同时统计 registry 与活跃宿主数。预期：旧宿主、旧 SVG 与清理周期的资源成对消失，不随轮次单调增加；不能只以关闭皮肤后清零判通过。
13. **[STYLE-13]** **调参前后视觉对照**：固定视口、宿主、背景与字号，将小按钮、抽屉和重文字面板分别移到纯黑、纯白、条纹及密集文字背景上，对 0%、50%、100% 调节前后按同区域截图比较。预期：普通背景厚度、抽屉分离和重文字面板的阅读底衬保持分档意图；光影、文字和底色没有因只调折射被意外覆盖。发现 CSS 数值不生效时，先看 `liquid-glass.md` 的内联写入归属。
14. **[STYLE-14]** **性能分工与全量重建**：在调参前后分别对全量 `apply`、拖动振幅、resize 重建和连续滚动作 Performance 录制；必要时在 CPU 降速下重复。记录真实长任务（>50ms）及其调用栈、map/Data URI 构建与 registry 数量，不把滤镜存在或旧的帧率叙述当通过指标。预期：没有持续阻塞输入的长任务，非玻璃设置不应触发无必要的全量重建，宿主删除后不应扩大后续遍历成本。
15. **[STYLE-15]** 验证 `#63` 与 `#64`：（a）在经典、毛玻璃、液态玻璃三套风格下依次打开 `#emby-hd-trailer-modal`（含切换宽屏与展开 `#jhsTrDiagBar`）、`#emby-detail-video-pop`（等待分辨率自适应完成）、`.jhs-whatslink-modal`、`#jdbe-preview-modal`（含 `.pm-top-bar`、`.pm-sites-bar` 与 `.pm-btn-refresh`）、`#efav-gallery-collect` 与 `#emby-note-tip`（含异步拉取女优资料高度变化后），预期六处界面在毛玻璃与液态玻璃下视觉风格统一、文字清晰可读，Chromium 液态玻璃下除 `#efav-gallery-collect`（全屏 Top Layer 保持 CSS 液态风）外其余五处均挂载 `url(#lg-` 折射且 `.emby-hd-trailer-diag-bar` 不出现嵌套 `backdrop-filter`；（b）在 Firefox / Safari 或模拟非 Chromium 环境下切换至「液态玻璃」（设置页与右键开关），预期 `<html>` 自动挂 `emby-style-glass` 而不挂 `emby-style-liquid`、页面无 `filter[id^="lg-"]`、弹出自动回退毛玻璃的提示且界面显示正常。
16. **[STYLE-16]** 验证 `#219`：在毛玻璃与液态玻璃风格与「完整全封面」模式下向下滚动详情页唤出 `#emby-compact-bar`，确认其顶部、左侧与右侧边缘紧贴视口无白边描边。

### 布局引擎与原生网格恢复

1. **[LAYOUT-01]** 在设置中心「外观与显示」把「展示布局」设为「瀑布流」，在主页滚动加载几页，然后点皮肤开关关闭皮肤。预期：原生网格对齐，没有整体右偏和大片空白；控制台执行 `document.querySelectorAll('.movie-list.emby-masonry, .movie-list .item[style*="translate"]').length` 得 0，`[...document.querySelectorAll('.movie-list')].map(l => l.style.height)` 全是空字符串。
2. **[LAYOUT-02]** 在开发者工具把网络限速设为 Slow 3G，在瀑布流主页封面还没加载完时关闭皮肤，等图片全部加载完。预期：第 1 步的两项检查仍然成立，卡片位置不再变化。
3. **[LAYOUT-03]** 再次开启皮肤。预期：瀑布流恢复，卡片按横向顺序排列（前几张铺满第一行）。
4. **[LAYOUT-04]** 瀑布流布局下打开收藏夹，找一张女优超过 4 人的卡片，点 `+N` 徽章，再点「收起」。预期：页面不跳转，其余女优展开，下方卡片随之下移且不重叠；收起后卡片恢复原高，空隙闭合。
5. **[LAYOUT-05]** 瀑布流布局下，在设置中心切换「展开全部共演演员」。预期：卡片高度变化后自动重排，没有重叠。
6. **[LAYOUT-06]** 在设置中心依次把「展示布局」切换为「瀑布流」「标准网格」「动态聚焦」。预期：切到后两种时卡片上没有内联 `transform`，动态聚焦网格行高正常，卡片没有被拉长。
7. **[LAYOUT-07]** 瀑布流布局下翻页，或靠无限加载进入下一页。预期：新页面的 `.movie-list` 自动带上 `emby-masonry` 类并完成排版。
8. **[LAYOUT-08]** 瀑布流布局下拖动改变窗口宽度后停下。预期：稍后按新宽度重新计算列数并重排，没有重叠。
9. **[LAYOUT-09]** 瀑布流布局下从主页切到「收藏夹」，再切回「主页」。预期：主页列表排版正常，没有停留在隐藏期间的错位状态。
10. **[LAYOUT-10]** **列数与局部宽度对照**：先读容器的 `clientWidth`、computed `--mz-col-w` 或画廊的 `--gc-size`，对照 `card-layout.md` 中的 `GAP`、round、clamp 公式和列宽计算，跨过一个列数跳变临界点后再调整列宽设置。预期：实际列数、列宽及元素位置符合公式，切布局或关闭皮肤后不留内联位移。
11. **[LAYOUT-11]** **内边距容器瀑布流对齐（`#220`）**：在带左右/上下内边距的 `.movie-list`（含经典、毛玻璃、液态玻璃风格及 `box-sizing: border-box`）开启瀑布流布局，验证卡片左右留白对称、高度贴合底部不截断。

### 卡牌倾斜

1. **[TILT-01]** 标准网格下，在首页卡片上缓慢移动光标，再移出卡片。预期：卡片随光标倾斜，光标所在一侧下压，光斑跟随光标；移出后约 0.2 秒内回正，光斑消失。
2. **[TILT-02]** 滚动加载更多、切换收藏夹筛选或排序后，再悬停卡片；在 Chrome 开发者工具的 Elements 里选中某个 `.box`，控制台执行 `getEventListeners($0).mousemove.length`。预期：倾斜幅度不变，无抖动；命令结果为 1。
3. **[TILT-03]** 把「展示布局」分别切到「瀑布流」和「动态聚焦」，悬停卡片。预期：卡片能倾斜，位置不跳动；动态聚焦下焦点卡放大的同时倾斜。
4. **[TILT-04]** 进入任一详情页，悬停相关影片行的卡片和金标荣誉卡。预期：只倾斜，不弹悬停大图（首页卡片的悬停大图见「动态聚焦与悬停大图」第 1 步）。
5. **[TILT-05]** 悬停详情页相关影片行的第一张卡片。预期：卡片以中心为轴倾斜放大，边缘可能被行容器轻微裁切。
6. **[TILT-06]** 「封面展现方式」选「完整全封面」，打开详情页向下滚动到紧凑条出现，悬停小封面；改变窗口大小后再悬停一次。预期：小封面向右下放大 2 倍；光标在放大后封面的中心时光斑居中、几乎不倾斜，移到右下角时光斑在右下角且倾斜不翻转；改变窗口大小后对齐不变。
7. **[TILT-07]** 保持全封面和皮肤开启，连续进入几部不同影片，再关闭皮肤和切换封面模式。用临时 instrumentation 按 `attachCompactPoster3D` 的绑定/解绑与宿主身份统计 poster 的 resize 监听；Chromium 控制台的 `getEventListeners(window).resize.length` 只能辅助观察，模式切换时其他模块的监听也会增减，不能把总数变化直接归因于小封面。预期：旧海报的监听随所有者销毁解除，关闭皮肤后不继续累积；不能只看聚合数相同就判通过。
8. **[TILT-08]** 用临时调试日志记录普通卡片同一次悬停中的 `px/py` 和 rotateX/Y。让光标分别位于中心、上方和右侧，再从不同方向回到同一物理位置。预期：中心接近 `(0,0)`，上为正 `rotateX`、右为正 `rotateY`，中心原点保持不变；同一光标点不会随着上一帧倾斜得到不同角度或高光位置。

### 动态聚焦与悬停大图

1. **[DF-01]** 标准网格下，光标停在首页某张卡片的封面上。预期：按「悬停大图延迟」（默认 0.8 秒）弹出未裁切的完整封面，页面变暗，信息栏显示番号、标题、评分、日期和标签；不出现浏览器原生的 title 提示。
2. **[DF-02]** 在同一张卡片上把光标移到封面下方的标题文字区，再移出卡片，然后移回封面。预期：进入文字区时气泡和遮罩立即消失；移回封面后，等待延迟时间会重新弹出。
3. **[DF-03]** 在完整设置里把「悬停大图延迟」分别调到 0.1 秒和 3 秒，「悬停大图大小」分别调到 25% 和 85%，然后悬停。预期：弹出时间和气泡宽度随设置变化，宽度不超过视口的 85%。
4. **[DF-04]** 光标分别停在视口上部和下部的卡片封面上。预期：在上部时气泡从光标下方弹出，在下部时从上方弹出，气泡顶边不进入顶栏。把「悬停大图大小」调到 85%、缩小窗口高度，再悬停中间一行。预期：气泡不闪烁，此时单击仍能打开影片详情页。
5. **[DF-05]** 「展示布局」切到「动态聚焦」，悬停一张卡片后把光标移出网格。预期：卡片为 2:3、无间距、无文字，显示的是封面右侧的人像；悬停的卡片放大，其他卡片缩小；光标移出网格后全部恢复原样。
6. **[DF-06]** 动态聚焦布局下，在收藏夹面板里切换筛选条件或排序，然后悬停一张卡片，再快速把光标甩出网格。预期：缩放和气泡都正常；离开后在控制台执行 `document.querySelectorAll('.movie-list.emby-dynamic-focus .item.is-focus').length`，结果为 0。
7. **[DF-07]** 气泡显示时滚动鼠标滚轮，停止滚动后移动一下鼠标。预期：滚动时气泡立即收起；移动鼠标后等待延迟时间会重新弹出。
8. **[DF-08]** 悬停直到气泡弹出，然后点顶栏 LOGO 的视图按钮切到收藏夹或 TOP250。预期：控制台执行 `document.querySelector('#emby-df-preview .dfp-title').textContent` 得到空字符串，执行 `getComputedStyle(document.getElementById('emby-df-preview')).visibility` 得到 `hidden`。
9. **[DF-09]** 在插件管理中关闭「悬停封面大图」。预期：三种布局下都不再弹出气泡，动态聚焦的放大和收缩照常工作；与「悬停预览视频」开关的联动同「短视频预览」第 8 步。
10. **[DF-10]** 开启「JAVDB 无水印封面」，打开开发者工具的 Network 面板，第一次悬停某张卡片，再悬停同一张；然后关闭「JAVDB 无水印封面」再悬停。预期：第一次悬停、气泡弹出时有一次完整封面的请求，再次悬停同一张卡片时没有新请求；关闭无水印封面后，悬停不产生图片请求。
11. **[DF-11]** 用左下角皮肤开关关闭皮肤，立即悬停原生卡片封面、滚动页面并观察卡片与 DOM；随后再开启皮肤悬停卡片。预期：关闭后原生卡片不再倾斜（`attachCard3D` 在 `!enabled` 时不绑定）或弹出皮肤气泡，`dfUnbindGlobalListeners()` 解绑全局 `mousemove` / `scroll` 巡检且文档中不存在 `#emby-df-preview` 与 `#emby-df-scrim`；重新开启皮肤后悬停大图与全局巡检正常恢复且监听不重复叠加。
12. **[DF-12]** 已入清单卡片角标（`favCardBadge`）：开启「已入清单卡片角标」（默认开启），在首页、搜索页、演员页、LTX 横轨、TOP250 与详情页相关影片行查看卡片。预期：属于至少一个清单的作品封面右上角显示加强描边红色 SVG 书签 `.emby-fav-ribbon`（各卡片渐变 `id` 唯一），卡片容器带 `.emby-in-list` 并在底部信息区呈现左侧 `3px` 硬边玫红竖条与玫粉极光横向柔隐渐变及封面下沿微光线（不改写标题/番号原 `:visited` 紫/白字色；悬停大图显示 `.dfp-inlist` 所属清单名称）；仅标记想看/看过、仅纠错或仅备注但无清单的作品不显示；收藏夹面板 `#emby-favorites-panel` 内部不显示。开启「状态快捷标记和预览图」（`quickStatusPreview`）后悬停带角标卡片，预期：`.has-csb:hover` 下缎带书签平滑淡出让位右上角剧照嗅探按钮，移出后恢复。在标准网格、瀑布流、动态聚焦（无缝宫格隐藏封面底边线）三种布局及经典、毛玻璃、液态玻璃三种风格下均清晰可见；在插件管理关闭该开关后立即移除全部 `.emby-fav-ribbon` 与 `.emby-in-list`，重新开启后恢复；关闭皮肤后零残留。

### 封面模式

1. **[COVER-01]** 「封面展现方式」为「融合模式」时，打开任一 `/v/` 详情页并向下滚动。预期：顶部是整张大封面，标题在下方；标题触及视口顶部时切成两栏裁切海报，标题位置没有明显跳动；在临界位置上下小幅滚动（70px 以内）不闪烁。
2. **[COVER-02]** 融合模式折叠后按 Home 或快速滚回顶部。预期：大图完整恢复，顶部无空白；控制台执行 `document.documentElement.classList.contains('cover-fusion-collapsed')` 返回 `false`。
3. **[COVER-03]** 融合模式折叠态下缩放窗口，再滚回顶部，然后再次下滚。预期：大图恢复；再次下滚时折叠点仍与标题对齐。
4. **[COVER-04]** 「视觉风格」切到「液态玻璃」，重复第 1～3 步。预期：滚动无卡顿，海报无残缺。
5. **[COVER-05]** 融合模式下在详情页点相关影片，进入另一部影片（站内换页，不刷新），再向下滚动。预期：新页面以展开态开始，折叠点与新页面的标题对齐。
6. **[COVER-06]** 「封面展现方式」选「完整全封面」，向下滚动，再向上滚回。预期：标题滚到顶栏下方时紧凑条 `#emby-compact-bar` 淡入，显示小封面、番号、标题和演员/日期/时长/评分；向上滚回标题下方约 80px 时淡出。
7. **[COVER-07]** 「封面展现方式」选「混合模式」，展开播放菜单。预期：顶部为清晰整封面，下方三栏，播放与操作按钮、金标荣誉卡位于右栏 `.emby-action-panel`；播放菜单向下右对齐，不越出视口。再切到「右侧裁切」。预期：右栏消失，按钮回到信息区。
8. **[COVER-08]** 融合折叠态下切到「右侧裁切」。预期：hero 回到普通两栏，没有多余上边距，之后滚动不再出现 `cover-fusion-collapsed`。从全封面模式切到其他模式。预期：之后滚动不再出现紧凑条。
9. **[COVER-09]** 分别在融合和混合模式下拖动「封面框架大小」，再来回切换模式。预期：两个模式各自保持自己的宽度。
10. **[COVER-10]** 在详情页按通用说明第 3 条关闭皮肤，再滚动页面。预期：`<html>` 上没有任何 `cover-*` 类，页面上没有 `#emby-compact-bar`，滚动时控制台无报错。
11. **[COVER-11]** 全封面下先滚出紧凑条，再通过站内链接进入主页或普通列表页，继续滚动。预期：`#emby-compact-bar` 被移除或隐藏，不会保留上一部影片的封面和标题，也不会在没有 hero 的滚动分支中恢复 `.show`。此项不得只通过切封面模式来验证。

### 筛选浮窗

1. **[FILTER-01]** 在收藏夹点「筛选」，勾选几位演员和一个片商，把评分拖到 3.5，然后分别用点遮罩、右上角关闭、「取消」三种方式关闭。预期：主列表和条件 chip 不变；再次打开时选项仍是打开前的状态。
2. **[FILTER-02]** 重新勾选后点「确定」，再点一张卡片进入详情页并返回。预期：主列表按条件刷新，chip 显示各条件；返回后条件仍在。
3. **[FILTER-03]** 勾选「只看有备注」，再取消勾选。预期：勾选时演员、导演、片商、系列只列出做过备注的实体，其余维度计数随之变化；取消后恢复。同时开启「想看」和「看过」。预期：结果为两者并集。
4. **[FILTER-04]** 在演员维度标题栏将切换胶囊切到「共演」，选演员 A，再选演员 B，点「确定」；最后切回「任一」。预期：选 A 后演员维度只剩与 A 共演过的人，括号内是共演部数，片商、类别等同步收窄；选 B 后继续收窄；确定后主列表只显示同时含 A 和 B 的作品，条件胶囊显示 `演员(共演)`；切回「任一」后恢复并集与全量候选。
5. **[FILTER-05]** 勾选「演员头像」，再切换「只看有备注」或「只看金标」。预期：演员维度正常显示头像，控制台无报错，演员列表不消失。
6. **[FILTER-06]** 先选中一位已识别为男的演员，再勾选「隐藏男优」，点「确定」。预期：该演员从候选中消失，确定后结果不受他限制。
7. **[FILTER-07]** 点击维度搜索框并输入。预期：1Password、Bitwarden 等密码管理器不弹出填充浮层；选项按关键词过滤，已选项始终显示。
8. **[FILTER-08]** 在预览画廊点「筛选」，点「确定」后切回收藏夹。预期：标题为「画廊筛选条件」，没有「常浏览排序」「只看未补全」「只看有备注」「想看」「看过」「最近发行」；确定后只影响画廊，收藏夹条件不变。在 TOP250 点「筛选」并确定。预期：标题为「TOP250 筛选条件」，确定后榜单刷新，收藏夹和画廊条件不变。
9. **[FILTER-09]** 打开名字含空格、逗号或「・」的片商页（如「S1 NO.1 STYLE」）和系列页，以及带别名的演员页，分别点「去收藏夹筛选」。预期：跳到收藏夹，只带该维度的条件，条件 chip 是整名而不是拆碎的词，能筛出对应作品。
10. **[FILTER-10]** 在弹窗内点「清空条件」。预期：当前视图的条件和开关立即清空，弹窗关闭，列表刷新；其他两个视图不受影响。
11. **[FILTER-11]** 验证 `#213`、「仅纠错记录」专属筛选与并发安全：收藏夹默认视图仅展示真实收藏（至少属于一个清单或带想看/看过标记），在筛选弹窗勾选「仅纠错记录」并确定后展示全部带有效 `customMeta` 的作品（同时涵盖已收藏的纠错记录与无清单无标记受保护记录，指定清单范围时取交集）且渲染专属 chip（经典、毛玻璃、液态玻璃风格可读）；反复打开范围下拉菜单不出现重复清单项，在多轮 `reload` 后仅在 `document` 触发一次 `emby-fav-changed` 防抖重载（无 `window` 重复监听）。
12. **[FILTER-12]** 收藏夹清单「不显示」屏蔽（策略 2）：在「全部清单」下拉菜单中点击某清单右侧「不显示」按钮。预期：按钮切换为「已隐藏」且清单名加删除线，工具栏显示 `全部清单（隐1）`，底部条件胶囊行**不再**插入 `不显示:<清单名>` 胶囊且仅屏蔽清单时不单独触发底部「保存组合」按钮；仅属于已隐藏清单的作品从封面墙、总数计数及筛选浮窗候选中移除；同时属于未隐藏清单的跨清单作品以及无清单仅标记作品仍正常保留；显式勾选该隐藏清单时优先放行展示；点击下拉菜单底部「恢复全部显示」或取消对应清单屏蔽可还原；刷新后屏蔽状态保持，且统计中心始终反映全库真实数据。经典、毛玻璃、液态玻璃三种风格下均清晰可读，关闭皮肤无残留。
13. **[FILTER-13]** 类别与金标严格交集筛选：在筛选浮窗中将「类别」标题栏胶囊切到「严格」，先选 `OL` 再选 `口交` 并确认。预期：选 `OL` 后弹窗内其余类别与所有维度计数实时收窄为与 `OL` 同时出现的交集数量；确认后主列表仅显示同时具备两个类别的作品，胶囊标为 `类别(严格)`；取消并重新打开弹窗不会残留未确认的严格开关草稿；画廊与 TOP250 各自保存独立的 `tagStrictMode` / `awardStrictMode` 且互不污染；金标「同入」与演员「共演」可独立同时开启。
14. **[FILTER-14]** 番号系列与导演备注及 5 类实体页点亮：分别打开 `/video_codes/{PREFIX}`、`/directors/{slug}`（及演员、片商、系列页），确认「去收藏夹筛选」旁均出现「备注」按钮；保存备注后按钮变为橙色点亮态（三套风格下可读），悬停该按钮弹出对应类型小标题与备注内容；在对应作品详情页悬停番号链接（`vcode:`）和导演链接（`director:`）均弹出带类型小标题的备注气泡，且 `vcode:` 备注不触发番号旁单部作品备注按钮点亮，也不被收藏夹「仅显示备注作品」误命中；在收藏夹悬停含导演备注的卡片大图时导演名呈橙色高亮，筛选浮窗勾选「只看有备注」时导演维度仅列出已备注导演。
15. **[FILTER-15]** 筛选组合保存、应用与同步：在收藏夹设置多维/严格筛选条件后，分别验证筛选弹窗底部「保存为组合」、条件胶囊行「保存组合」与工具栏「快捷组合 ▾」顶部保存入口；保存小窗 `#efav-preset-mask` 应自动填充推荐名称、切换清单/排序勾选时实时刷新预览文案、按 `Esc` 或在遮罩外按下并抬起可关闭，在输入框内选中文本拖到遮罩松开不误关。验证置顶至 `.efav-pinned-presets` 一键快捷条后，点击可切换应用与取消应用（再次点击已激活组合复位条件），手动改动筛选条件或删除胶囊后激活高亮自动解除；验证下拉菜单内的覆盖更新、重命名、删除及键盘方向键/`Esc` 导航。导出 JSON 后执行合并导入（含本机独有与导入同 `id` 较新 `updatedAt` 组合）确认并集保留不丢失；验证两个标签页间的组合增删改可经 `BroadcastChannel` 实时同步，在经典、毛玻璃、液态玻璃三套风格下清晰可读且关闭皮肤后无残留。
16. **[FILTER-16]** 演员马甲关联与联合筛选：打开任一演员主页 `/actors/{slug}`，点击「关联马甲」按钮 `#emby-actor-link-btn` 打开 `#emby-actor-link-mask`，通过关键词搜索或粘贴 `/actors/{slug}` 链接关联另一演员；确认按钮亮起并显示计数、页内出现 `#emby-actor-link-bar` 跳转胶囊（可一键跳往另一主页且双向可见）。在详情页悬停该演员 chip 确认 `#emby-note-tip` 显示 `.ap-links-box` 与 `.ap-link-chip` 跳转链接；点击演员页「去收藏夹筛选」确认自动展开两马甲合并筛选；在筛选弹窗演员维度确认带 `🔗` 徽标且共演模式下 `(马甲A OR 马甲B) AND 演员X` 与同时选中同组双马甲均正确命中；在编辑窗解除关联后跳转条与角标同步消失。三套风格下清晰可读，关闭皮肤无残留。
17. **[FILTER-17]** 5 类原生收藏同步、筛选高亮与「我的关注」面板：在「获取和整理收藏」（图标 `docs_apps_script`，已移除重复的「同步已收藏演员」入口，仅保留图标为 `demography` 的「同步全部 5 类关注」）或 `#efav-following-mask`（标题图标 `loyalty`、同步按钮图标 `demography`）点击「同步全部 5 类关注」，确认仅在登录态发请求、按 1200ms 礼貌间隔抓完演员/系列/番号系列/片商/导演并汇总计数。打开收藏夹筛选浮窗，确认新增 `番号系列`（`codePrefixes`）维度、5 类实体已关注项标红心 `♥`（`.is-fav`），草稿态切换「♥ 仅看已关注」与「已关注置顶」实时重绘且取消不污染状态。点击工具栏 `#efav-following-btn`（图标 `loyalty`）打开 5 分类聚合面板，验证分类 Tab 计数、搜索、子筛选胶囊（`有新片` 图标 `fiber_new` / `本地已有` / `仅看未入库` / `仅有备注`）、排序、`前往 JAVDB ↗`、`去收藏夹筛选` 及 `编辑备注`（`#emby-note-mask` 盖在 `#efav-following-mask` 之上且保存后实时刷新卡片备注条）。三套风格下清晰可读（液态玻璃下内部卡片无双层模糊），关闭皮肤无残留。
18. **[FILTER-18]** 关注面板升级（片商 LOGO、演员竖版卡片与性别滑块、增量提醒）、详情页多语言与快捷设置滑块迁移：
    - 在「我的关注 → 片商」确认 `S1 NO.1 STYLE` / `MOODYZ` / `SOD Create` / `Madonna` 等大厂显示真实 LOGO，无标个人卖家显示渐变字标；点击某片商图标打开 `#efav-maker-logo-mask`，测试非法链接拒绝、`https://` 自定义链接保存/预览与「恢复自动」重置；确认未命中缓存的片商经 Wikidata 匿名查询后原地更新且关闭弹窗立即中止在途队列。
    - 在「我的关注 → 演员」确认三段滑块 `全部 / 女优 / 男优` 正常切换（无性别表时展示引导提示），标签栏右侧 `#efav-follow-actor-tools` 同行依次排布列数滑块（`2～6 列`，海报与详情各自记忆至 `javdbEmbyFollowActorPosterCols` / `javdbEmbyFollowActorDetailCols`，拖动实时切换 `--efav-actor-cols` 且不重建卡片）与 `[ ▦ 海报 | ▤ 详情 ]` 切换器（持久化至 `javdbEmbyFollowActorView`），且收藏夹工具栏 `#efav-following-btn` 位于 `#efav-notes-work-btn`（「仅显示备注作品」）正后方；海报视图默认 4 列 3:4 全幅竖版海报（顶部状态/计数/`+N`、底部点分档案/备注、悬停浮现筛选/主页/备注圆钮、点击海报主区筛选本地作品），详情视图默认 3 列左图紧凑卡（`5.9em` 竖幅人像、点分档案去灰框、单行软主题色 `筛选作品` + 图标 `↗` / `✎`）；排序下拉支持 `最近收藏 新→旧`（`collectDesc`）与 `最早收藏 旧→新`（`collectAsc`）；无码演员（官方 `<span class="info">无码</span>` 或主页 `(无码)`）在关注面板与演员搜索/关联弹窗中均显示干净姓名 + `无码` 徽标（且搜索结果不混入 `/actors/censored|uncensored|western`），并支持搜索「无码」筛出；已缓存维基资料即时展示，未命中（`_miss`）或请求失败时干净显示 `暂无维基资料` 不卡加载中，未缓存非男优在「女优信息」开启时随滚动串行 1200ms 补全并原地刷新单卡；千条列表每批 60 张触底追加。
    - 验证 5 类实体实时收藏同步与跨标签广播：在任意演员/系列/片商/导演/番号系列页（或详情页演员悬浮卡）执行收藏/取消收藏后，拦截 `fetch`/`XHR` 的 `POST`/`DELETE /{seg}/{id}/collect|uncollect` 2xx 非重定向响应并即时置顶写入或移除 `meta.fav_entities_v1`（附 `collectedAt`），同步刷新当前标签与同源其他标签页的「我的关注」面板（先完成 `reloadFromDb` 再派发事件）。
    - 验证演员 `siteCount` 零额外请求顺带采集：打开任一已关注演员 `/actors/{slug}` 主页后回到关注面板，确认该演员同步了站内影片总数与 `uncensored` 标记并清零 `+N` 未读提醒（未关注演员不被写入关注库）；运行「识别性别」时顺带批量回写已关注演员的 `siteCount` 与 `uncensored`。
    - 验证 `FavoriteEntityManager` 增量提醒：将某条实体 `siteCount` 调低后模拟采集/同步更大数值，确认出现 `+N 新` 徽标、工具栏 `#efav-following-btn` 显示未读实体数徽标、`有新片` 子筛选命中且点击 `+N 新` / `前往 JAVDB ↗` / `全部已读` / 访问对应实体页可清零。
    - 将 JAVDB 切换为简体中文、繁体中文、English，分别打开任意影片详情页，确认左侧字段标签、评分文案、复制/备注/编辑按钮、预览区标题及底部推荐标题随语言切换且英文模式下 `.em-k` 无折行挤压。
    - 确认收藏夹工具栏已移除封面大小滑块，顶部快捷设置「外观微调」第一行出现「卡片显示大小」（`#qs-card-size`，`180–560px`），拖动可实时调整卡片列宽并与设置中心 `#full-card-size` 同步。

### 每周推荐与手气不错

1. **[HOME-01]** 经典风格、标准网格下打开首页，滚到底触发无限滚动。预期：标签栏在推荐条之上，推荐区是单行横向滚动轨，左右箭头按钮可滚动；新卡只追加到主网格，推荐条上的部数不变。
2. **[HOME-02]** 「展示布局」分别切到「瀑布流」和「动态聚焦」。预期：推荐横栏仍是单行横向滚动，卡片没有绝对定位，也没有聚焦缩放。
3. **[HOME-03]** 在推荐条上点「收起推荐」后刷新。预期：保持收起。在开发者工具 Application → Local Storage 里找到值等于当前 `h1[data-controller="recommend"]` 的 `data-cookie-key` 的那一项（即 `REC_SEEN_COOKIE_KEY`），把值改成别的字符串后刷新，再点「展开推荐」。预期：刷新后收起的条上出现「NEW · 本期上新」；展开后角标消失，该项的值变回当前期的 `data-cookie-key`。
4. **[HOME-04]** 在快捷设置「首页推荐区」里依次选「单行精选横栏」「默认收起胶囊」「彻底隐藏」。预期：完整设置的「首页「每周推荐」展示」同步变化；胶囊模式默认收起，横栏模式默认展开，彻底隐藏时推荐条和横栏都不显示，主网格不受影响。
5. **[HOME-05]** 推荐处于展开态时，把「视觉风格」分别设为「毛玻璃」和「液态玻璃」，点标签栏的「手气不错」，再切回主页。预期：面板背后看不到推荐封面、公告条和原生分类栏；面板内卡片正常显示，三种布局下都正常；切回主页后推荐横栏恢复展开。
6. **[HOME-06]** 在手气不错面板连续点「换一批」，然后切到别的标签再切回。预期：Network 面板里每次点击出现一个新的 `/lucky?_t=` 请求，卡片换成新一批，没有 `/v/` 请求；切回后显示的仍是上一批，不发新请求。
7. **[HOME-07]** 关闭「主页显示「手气不错」入口」，再用 `/#lucky` 打开首页。预期：首页标签栏和顶栏 LOGO 的视图按钮同时去掉该项；关闭时如果正在该面板，回到主页；用 `/#lucky` 打开时停在主页。
8. **[HOME-08]** 直接访问原生 `/lucky`。预期：底部没有「已经到底了」，原生「换一批」按钮是皮肤样式，液态玻璃风格下有折射效果。
9. **[HOME-09]** 皮肤关闭时在原生首页收起推荐区，再开启皮肤，然后在首页关闭皮肤。预期：`#emby-rec-bar` 消失，原生推荐标题恢复，推荐卡的 `<a>` 上没有 `.box` 和 `data-emby-added-box`，推荐区仍是收起状态。
10. **[HOME-10]** 分别在经典、毛玻璃、液态玻璃三套风格下，从影片详情页（`/v/{slug}`）和列表页点击顶栏 LOGO 菜单中的「手气不错」。预期：`#emby-lucky-panel` 计算背景非透明，底层 `#emby-detail-root`、`#emby-detail-bg`、`#emby-detail-scrim`、`#emby-compact-bar`、`.video-detail`、`#footer`、`.float-buttons` 均处于 `display:none`，无背景穿透错乱；切回主页后原页面恢复正常显示。

## 六、预览、媒体与外部站点

### 演员头像与实体悬浮卡

1. **[AVATAR-01]** 在设置中心「插件管理」开启「演员头像高清替换」，打开一部有男演员、且该男演员被 Gfriends 收录的详情页。预期：男演员 chip 的 `<img>` 地址以 `https://testingcf.jsdelivr.net/gh/gfriends/gfriends@master/Content/` 开头，图片正常显示，`<img>` 上没有 `data-gf-failed`。
2. **[AVATAR-02]** 按通用说明第 5 条打开收藏库的 `meta` 表，删除值里带 `time` 和 `map` 字段的 Gfriends 索引记录，然后刷新详情页。预期：首屏显示官方头像，Network 面板出现 `Filetree.json` 请求，下载完成后页面不刷新，头像即换成高清地址。再刷新一次。预期：Network 面板没有 `Filetree.json` 请求，演员 chip 直接显示高清头像，`<img>` 上没有 `data-gf-failed`。
3. **[AVATAR-03]** 在 Network 面板屏蔽 `testingcf.jsdelivr.net` 后刷新详情页和收藏夹页。预期：头像退回官方头像，对应 `<img>` 带 `data-gf-failed="1"`。再屏蔽官方头像所在的图床域名（`<img>` 的 `data-official-avatar` 里的域名）后刷新。预期：收藏夹卡片、共演折叠徽章和详情页演员 chip 都显示按名字配色的首字徽章（分别是 `efav-actor-ava-fallback`、`efav-stack-circle-fallback`、`emby-actor-ava-fallback`），控制台没有持续刷屏的图片加载错误。
4. **[AVATAR-04]** 在设置中心「插件管理」关闭再开启「演员头像高清替换」。预期：页面不刷新，详情页和收藏夹里的头像在官方头像与高清头像之间切换；已带 `data-gf-failed` 的图片始终保持官方头像。
5. **[AVATAR-05]** 开启「女优信息与收藏标记」，在 localStorage `jhs_actress_info_v3` 里删掉某位女优的记录，在详情页悬停她的 `.emby-actor-chip`。预期：`#emby-note-tip` 立即出现名字、收藏按钮和「资料获取中…」，资料返回后补上年龄、身高、三围，卡片位置随高度变化重新调整。在资料返回前快速移到另一位演员。预期：新卡片里不出现前一位演员的资料。
6. **[AVATAR-06]** 悬停一位维基百科上没有词条的演员，10 分钟后再次悬停。预期：卡片显示「暂无生平资料」，localStorage `jhs_actress_info_v3` 里该名字的记录是 `{ _miss: true, _v4Safe: true, _ts }`；10 分钟后再次悬停时，Network 面板重新出现 `wikipedia.org` 请求。
7. **[AVATAR-07]** 悬停一位不在 `_seedAliasGroups` 里、JAVDB 显示名是中文写法的女优。预期：能取到资料；资料经中文维基桥接取得时，localStorage `jhs_actress_aliases_v1` 里出现以该显示名为键的记录，值里包含她的中文词条名和日文词条名。
8. **[AVATAR-08]** 在设置中心「插件管理」关闭「女优信息与收藏标记」，刷新详情页后悬停演员 chip。预期：卡片显示「暂无生平资料」，Network 面板没有 `wikipedia.org` 请求。
9. **[AVATAR-09]** 关闭皮肤，在 Network 面板屏蔽原生演员头像所在的图床域名，然后浏览原生演员列表或详情页。预期：加载失败的原生头像不被脚本改写或隐藏，`<img>` 上没有 `data-img-fb-tries`（`imgFbTries`）属性，也没有被设为 `display: none`。
10. **[AVATAR-10]** 验证维基限流保护、候选词条校验与头像降级细节（`#99`、`#100`、`#101`、`#102`、`#105`、`#106`、`#107`、`#168`、`#175`）：（a）拦截 `wikipedia.org` API 返回 HTTP 429 或断网后悬停曾缓存但已过期的女优 chip，预期不写入 `_miss` 负缓存且仍可保留过期正面缓存，悬停同名非女优条目（如普通地理/虚构词条）时经中文/日文 `opensearch` 正文与基础标题校验后被拒绝且 `jhs_actress_aliases_v1` 不记录错误别名；（b）拦截 Gfriends CDN 返回失败后刷新多次，确认 `jhs_gfriends_last_fail_at` 写盘并在 15 分钟内不重发请求，且 IndexedDB 中存在已过期非空索引时降级保留 `staleMap` 高清头像；（c）测试含单引号/括号/空格的头像 URL 经 `formatCssBgUrl` 正确转义于 `.ava` 背景，悬停头像与详情演员编辑弹窗 `#actor-search-popover` 在三套风格下分别在图床失败时隐藏 `<img>`、清空 `.ava` 背景并显示居中白色首字圆形徽章（保留已收藏红心与已排除斜红线叠层，且收藏夹筛选弹窗 `.efav-opt-name` 不受影响）；当 Gfriends 与官方头像双双失败（`data-official-failed="1"`）后反复切换「演员头像高清替换」开关时，破损 `<img>` 始终保持隐藏、首字圆形徽章不被盖住。
11. **[AVATAR-11]** 多语种别名高清头像匹配、目录质量优先与维基日文名优先查询：打开「我的关注」→「演员」，找到主名为中文译名但别名含日文名的演员（如 `Vw4wG` `初愛宁宁` / `初愛ねんね`），确认：（a）头像 `src` 自动命中 Gfriends 高清图（`4-Kawaii/初愛ねんね.jpg` 等）且 `<img>` 带 `data-actor-slug`；（b）点击该卡片筛选后可完整命中收藏库内以日文名存储的全部作品（如 `共 51 部`），不因仅筛单个中文主名得出 `0 部` 且不堆满无作品死别名胶囊；（c）`三上悠亚`（经别名组）、`角奈保`/`Misa`（经无字表纯算法折叠：NFKC + 去空格符号 + 大小写 + 片/平假名归一）命中最高质量目录头像（如 `0-Hand-Storage`）；（d）存在日文假名别名时，即使中文主名曾记录 `_miss`，悬停或关注面板仍优先使用日文名查询维基百科并在命中后回写别名组与缓存。
12. **[AVATAR-12]** 方案 2-B 圆形/海报双槽选图、圆框聚焦人脸与关注面板精简：（a）打开「我的关注」确认顶部已移除「全部」Tab，仅保留 `演员`/`系列`/`番号系列`/`片商`/`导演` 5 个分类且默认直接进入「演员」页（外层按钮仍显示 5 类总数）；（b）海报视图中有备注的卡片（如 `花衣つばき` / `宇佐美すい`）不再存在 `.efav-poster-note-pin` 与漏斗按钮重叠，第 3 颗编辑备注按钮 `.efav-pa-btn.has-note` 在浅色/深色背景均清晰可见；（c）详情页/收藏夹卡片/筛选弹窗/关联弹窗的圆形头像 `<img>` 均携带 `data-avatar-shape="circle"` 且计算样式 `object-position` 为 `50% 18%`（聚焦上半脸），且优先匹配 `6-Tpowers`/`8-Ideapocket` 等高清 1:1 方图槽，竖版海报墙仍走 2:3 竖图并避开 `1-Diaz`/`8-Cmore`/`y-无垢` 横版目录。
13. **[AVATAR-13]** 「我的关注」女优重换一张照片与持久化偏好：（a）确认 `meta.gfriends_actor_index_v5` 含 `folders`/`map`/`squareMap`/`multiMap`；（b）在「我的关注 → 演员」（海报与详情两视图）找到多图演员（如 `浜崎真緒`、`三上悠亜`、`初愛ねんね`），确认桌面端及宽屏触控本（`> 720px`）海报视图非悬停态 `.efav-poster-acts` 默认隐藏（`opacity: 0`、`pointer-events: none`）、悬停单卡时平滑显示（`opacity: 1`、`pointer-events: auto`），点击 `[data-fa="cycle-photo"]` 换图按钮后即时切换下一张照片、按钮天蓝高亮（`.is-custom-ava`）并弹出 `(序号/总数 · 目录名)` 提示，鼠标移开后不因点击滞留常显（键盘 `:focus-visible` 可达；窄屏移动端 `<= 720px` 或弹窗收到真实 `pointerType === 'touch'` 触控时切入常显，鼠标交互立即恢复悬停显隐），6 列海报模式下 4 颗按钮不重叠；（c）刷新页面后自选写真仍持久化（从 `meta.actor_avatar_prefs_v1` 恢复，同步作用于收藏夹卡片/筛选弹窗/详情页），按住 `Shift` 点击换图按钮可恢复默认写真并清除高亮；（d）导出备份确认含 `actor_avatar_prefs_v1` 且排除可重建的 `gfriends_actor_index_v5` 与 `official_tags_dict_v1`。

### 图床、相对路径、无水印封面与图片降级

1. **[IMG-01]** 在设置中心「外观与显示」开启「JAVDB 无水印封面」，打开一部已在收藏夹中的作品详情页，等被动采集写库后，按通用说明第 5 条打开收藏库的 `movies` 表，找到该番号。预期：`coverLarge` 是 `/covers/...` 形式，不含域名，也不是 `blob:`。
2. **[IMG-02]** 同样设置下打开任一列表页。预期：封面右下角没有水印；Elements 里封面 `img` 的 `src` 是 `blob:`，`data-javdb-app-cover-orig` 是 jdbstatic 原地址。
3. **[IMG-03]** 同样设置下把「封面展现方式」设为「完整全封面」，打开详情页并向下滚动到出现紧凑条。预期：主封面、背景虚化和紧凑条海报都没有水印。
4. **[IMG-04]** 在列表页打开设置中心，关闭「JAVDB 无水印封面」。预期：封面立即换回带水印原图，`img` 上不再有 `data-javdb-app-cover` 和 `data-javdb-app-cover-orig` 属性。
5. **[IMG-05]** 在第 3 步的详情页关闭「JAVDB 无水印封面」。预期：主封面、背景虚化和紧凑条海报都换回带水印原图，没有裂图。
6. **[IMG-06]** 验证无水印封面关闭态续行例外（[ADR-0017](../adr/0017-skin-opt-in-strict-activation.md)）：（a）开启过皮肤与「JAVDB 无水印封面」后点击左下角开关关闭皮肤回到原生页面，并在关闭态下刷新首页或翻页浏览详情页，确认原生封面的 `src` 仍为无水印 `blob:`（脚本自建浮层不残留，鉴权页 `/login` 不生效）；（b）重开皮肤后在设置中心关闭「JAVDB 无水印封面」开关再关闭皮肤，确认封面还原为 jdbstatic 原地址；（c）删除 `localStorage` 中 `STORAGE_KEY`（`javdbEmbyEnabled`）与 `javdb_plugin_javdbAppCover` 模拟首次安装刷新首页，确认原生页面保持 jdbstatic 原地址、零替换与零 `tp.spfcas.com` 请求。
7. **[IMG-07]** 皮肤与「JAVDB 无水印封面」开启时，在详情页打开灯箱，点「收藏此图」收藏一张剧照，再到首页「预览画廊」查看。预期：该记录的封面正常显示；收藏库 `gallery` 表里该记录的 `coverUrl` 是相对路径。
8. **[IMG-08]** 在收藏库 `meta` 表删除 `lastImgHost` 条目，在首页等有 jdbstatic 封面的页面刷新，再打开「收藏夹」标签。预期：`lastImgHost` 重新写入当前图床；库里有完整地址时出现「封面图片域名已更新」提示，相关记录的封面字段变为相对路径；库里全是相对路径时不提示。
9. **[IMG-09]** 「JAVDB 无水印封面」开启时打开详情页，趁页面上的封面还没全部替换完，点预览栏的高清预告片按钮打开播放器，然后关闭播放器。预期：播放器打开后，Network 里不再发起新的 `tp.spfcas.com` 请求；关闭播放器后，未完成的封面替换继续。
10. **[IMG-10]** 「JAVDB 无水印封面」关闭时，在收藏夹的 Elements 里把一张卡片封面 `img` 的 `src` 改成不存在的 jdbstatic 地址。预期：图片换成 `data-large` 指向的大图。把 `data-large` 也改成不存在的地址，再改一次 `src`。预期：图片最终隐藏，Network 里没有对同一地址的循环请求，`data-img-fb-tries` 不超过 5。
11. **[IMG-11]** 关闭皮肤，在原生列表页的 Elements 里把某张封面的 `src` 改成不存在的地址。预期：图片保持浏览器原生的裂图表现，不被隐藏，也没有 `data-img-fb-tries` 属性。
12. **[IMG-12]** 验证图床规范化与自定义演员头像：在库中写入含 `/rhe951l4q`、`small_covers/`、`blob:` 或 `https://` 旧域名的测试记录（含 `customMeta.actors.added[].avatar`）与备份文件后导入并打开收藏夹，再于无水印封面开启的列表页执行快捷标记建库；同时使 `data-official-avatar` 指向 `c0.jdbstatic.com/.../rhe951l4q/...` 触发 `handleImgFallback`。预期：导出不含 `lastImgHost`、导入后清除旧 `lastImgHost` 并统一剥离规范化路径；`ensureImgHost` 修复脏记录且全库已规范化时不弹窗提示；无水印封面下的快捷标记不入 `blob:`；添加自定义演员保存相对路径并在详情页 chip 正确拼上当前图床域名；`handleImgFallback` 回退自动抹除 `/rhe951l4q` 且将 `/small_covers/` 改为 `/thumbs/`。
13. **[IMG-13]** 在开启「JAVDB 无水印封面」与「完整全封面」模式下打开详情页并滚动呼出 `#emby-compact-bar`（分别在 `classic`、`glass`、`liquid` 风格下检查）：控制台检查 `#emby-compact-bar .ecb-poster img` 的 `data-javdb-app-cover-orig` 为非 `blob:` 原地址，且关闭无水印开关或皮肤时随 `restoreAll` 立即复原而不残破图；随后在主页/列表页开启「悬停封面大图」与「JAVDB 无水印封面」，快速连续悬停卡片 A 后立即移至卡片 B。预期：`#emby-df-preview img` 只展示卡片 B 的无水印图而不保留卡片 A 图像、`dfExpectedCover` 或 `blob:` 原图属性（`#163`、`#165`）。
14. **[IMG-14]** 验证 `#212` 无水印封面背景与重启：`JavdbAppCoverService.stop()` 后重新开启并进入详情页，确认 `pauseDepth` / `paused` 已复位正常替图，且悬停切换卡片触发 `storeBlobUrl` 淘汰旧缓存时不误吊销仍在展示的 `#emby-detail-bg` 背景图 `blob:` URL。

### 剧照嗅探

1. **[PREVIEW-01]** 在设置中心「插件管理」打开「状态快捷标记和预览图」。在列表页把鼠标移到一张卡片上，点封面右上角的 `image_search` 按钮。预期：按钮进入加载动画，成功后打开 `#jdbe-preview-modal`，标题旁的计数为 `1 / N`，顶部「预览图源：」一栏里当前来源的按钮高亮。
2. **[PREVIEW-02]** 接上一步，按通用说明第 5 条打开收藏库的 `meta` 表。预期：有 `jhs_prev_<番号>` 和 `jhs_prev_<番号>:<siteId>` 两条记录（番号为大写），`value.data.status` 为 `success`。刷新页面后再点同一张卡片。预期：弹窗立即打开，按钮没有加载过程；按通用说明第 4 条查看，没有发出新的嗅探请求。
3. **[PREVIEW-03]** 对一个各源都没有剧照的番号点卡片上的嗅探按钮。预期：15 秒内出现「未能嗅探到 <番号> 的预览图」提示（详情页按钮的提示是「未能嗅探到 <番号> 的外部预览大图」），`meta` 表里没有新增这个番号的 `jhs_prev_` 记录。
4. **[PREVIEW-04]** 打开一个 ProjectJav 有收录的番号的弹窗，在顶部点「ProjectJav」。预期：`#pm-main-image` 和 `.pm-gallery-thumb` 的 `src` 不含 `images.projectjav.comhttps`，没有 `width`、`height` 参数，原地址里的其他查询参数仍在。再点「BlogJav」。预期：Pixhost 图片地址是 `imgN.pixhost.to/images/…`，不是 `tN.pixhost.to/thumbs/…`。
5. **[PREVIEW-05]** 找一个番号，它在某个第三方站点的搜索结果里既没有本身，也没有包含它的更长番号，只有别的作品。在这个番号的弹窗里切到该源。预期：提示「从 <站点名> 未能获取到预览图」，弹窗仍显示原来的图片，不出现别的作品的剧照。
6. **[PREVIEW-06]** 在设置中心「外部网站」→「预览图嗅探与抓取站点」打开右侧总开关，拖拽调整顺序、关闭一个源、添加一个自定义源，刷新页面后重新打开这一页。预期：顺序、启停和自定义源都保持，只有自定义源带「删除」按钮。再在控制台执行 `localStorage.setItem('javdb_preview_sites', JSON.stringify(JSON.parse(localStorage.getItem('javdb_preview_sites')).filter(s => s.id !== 'projectjav')))` 并刷新。预期：列表里 ProjectJav 出现在「JAVDB官方剧照」之前，其余条目的顺序和启停不变。
7. **[PREVIEW-07]** 在设置里把「JAVDB官方剧照」拖到第一位。打开一个有官方剧照、之前没有嗅探过的详情页，点「預覽圖 / 預覽影片」标题旁的嗅探按钮 `.emby-preview-sniff-btn`。预期：弹窗立即打开，图片与页面预览区的剧照一致，第一张是剧照而不是预告片入口，「JAVDB官方剧照」按钮高亮；按通用说明第 4 条查看，没有 `/search` 请求。
8. **[PREVIEW-08]** 打开预览弹窗，按通用说明第 3 条关闭皮肤。预期：弹窗和卡片上的 `.cover-status-buttons` 都被移除，第 3 条的检查都通过。重新开启皮肤，在设置中心关闭「状态快捷标记和预览图」。预期：所有卡片上的快捷标记与嗅探按钮消失。
9. **[PREVIEW-09]** 验证剧照嗅探边界匹配、配置模板、分段预算、L1 短期负缓存与弹窗清理竞态（`#111–#117`、`#158–#161`）：（a）在设置中心「外部网站」→「预览图嗅探与抓取站点」确认 `JAVDB官方剧照` 模板框只读禁用，修改 `JavFree` 镜像模板为包含 `{code}` 的可达或测试域名后清除其负缓存并抓包确认请求发往新模板域名，留空保存可恢复默认；（b）用含小写字母且有官方剧照/预告片的详情页验证 `currentPageCode()` 忽略大小写直读当前页、且不把 `.preview-video-container` 当剧照，对搜不到精确结果的番号（如只有 `ABP-1001` 的 `ABP-100`）验证内置与自定义源均不误匹配；（c）添加使用相对图片路径且需走站内搜索的自定义预览源，确认图片地址按目标站解析且不抓取搜索结果其他卡片封面；（d）首个源超时/缓慢时后面的启用品仍在 15 秒总时限内获得尝试机会，而各源确认无结果后 60 秒内重按同一番号直接命中 L1 负缓存（IndexedDB `meta` 不写 `no-data`），超时或网络报错时不写负缓存；（e）打开 `#jdbe-preview-modal` 后执行快速先点慢源再点快源验证仅展示后选来源，以及在缩放拖拽后通过关闭插件开关、关闭皮肤或 SPA 换页验证 `ModalView.close()` 注销 `window` 上的 `mousemove`/`mouseup`/`keydown` 监听（`getEventListeners(window)` 不累积）。
10. **[PREVIEW-10]** 验证 `#118` 剧照弹窗手动「重新嗅探」：在已缓存剧照的番号上打开 `#jdbe-preview-modal`（分别在经典、毛玻璃、液态玻璃三套风格下检查顶栏 `.pm-btn-refresh` 按钮），点击「重新嗅探」。预期：按钮进入加载态并主动清除该番号对应的 L1 内存与 IndexedDB `jhs_prev_` 旧缓存后重新发起网络抓取；成功时刷新画廊并提示数量，无图时提示「重新嗅探未能获取到预览图（已清除旧缓存）」且不再回弹旧缓存。
11. **[PREVIEW-11]** 验证 `#162` 作用范围说明：在设置中心「插件管理」、顶部快捷设置及「外部网站」→「预览图嗅探与抓取站点」查看「状态快捷标记和预览图」开关描述，并关闭该开关。预期：文案明确说明开关仅作用于列表页卡片封面，详情页 `.emby-preview-sniff-btn` 保持独立可用并继续使用已配置的预览站点顺序。

### 短视频预览

以下检查涉及短视频预览请求与状态切换。MissAV（`d.surrit.com`）与 123AV 来源的请求均由脚本管理器发出，查看方法见通用说明第 4 条。

1. **[VIDEO-01]** 在控制台执行 `localStorage.removeItem('javdbEmbyDfVideoPreview')` 后刷新，在列表页悬停一张卡片封面。预期：只弹出大图，日志出现 `Video preview feature is disabled in settings`，没有 `Concurrently requesting`；设置中心「外观与显示」里的「悬停预览视频」为关闭。
2. **[VIDEO-02]** 打开「悬停预览视频」，「预览视频延迟」保持 0.6s，悬停一张常见有码影片的封面约 1.5 秒。预期：日志依次出现 `Delay before playback: 600ms`、`Concurrently requesting`、`123AV preview fetched successfully` 或 `MissAV preview fetched successfully`；视频静音淡入并循环，气泡大小和位置不跳动。
3. **[VIDEO-03]** 等上一步的视频开始播放后移开，再悬停同一张卡片。预期：出现 `Hit cache for:`，没有新的 `Concurrently requesting`，视频很快开始播放。
4. **[VIDEO-04]** 悬停一张没有预览片段的卡片，移开后再次悬停。预期：第一次出现 `No preview video available`，气泡保持静态封面；再次悬停只出现 `Delay before playback` 日志，不再出现 `Concurrently requesting`。
5. **[VIDEO-05]** 快速扫过多张卡片，或在大图弹出后 0.6 秒内移开。预期：没有 `Concurrently requesting` 日志。
6. **[VIDEO-06]** 在一张卡片出现 `Concurrently requesting` 后、视频出现前，迅速移到相邻卡片并停留。预期：第二张卡片的气泡里只播放它自己的片段，或保持静态封面；移开再回悬停此前尚未完成取流的同一张卡片，控制台不重复输出同一番号的新一轮 `Concurrently requesting`。
7. **[VIDEO-07]** 在设置中心把「预览视频延迟」分别调到 3.0s 和 0.1s 后悬停，然后关闭再打开设置中心。预期：日志分别显示 `Delay before playback: 3000ms` 和 `Delay before playback: 100ms`，开始播放的时机随之变化；重新打开设置中心后，滑块位置和括号里的数值与刚才的设置一致。
8. **[VIDEO-08]** 在设置中心的插件管理关闭「悬停封面大图」。预期：「悬停预览视频」同时变为关闭。再打开「悬停预览视频」。预期：「悬停封面大图」一并开启。在顶部快捷设置浮层重复这两步。预期：结果相同。
9. **[VIDEO-09]** 「悬停预览视频」关闭时打开一部影片的详情页，把光标移到「預覽圖 / 預覽影片」标题旁的视频按钮（悬停提示为「悬停播放预览视频」）上。预期：约 0.1 秒后弹出窗口，先显示「正在加载预览视频...」，开始播放后窗口按视频比例调整，标题栏显示分辨率，画面不拉伸、无黑边；光标移入窗口后可以拖动进度条；按 Esc 能关闭。
10. **[VIDEO-10]** 等上一步的视频播放过后关闭弹窗，再次打开同一部影片的视频弹窗。预期：日志出现 `Hit cache for:`，没有新的 `Concurrently requesting`。
11. **[VIDEO-11]** 打开一部没有预览片段的影片的详情页视频弹窗。预期：加载态结束后显示「暂无可用预览视频」。
12. **[VIDEO-12]** 把浏览器窗口缩窄到约 500px 宽后打开详情页视频弹窗。预期：弹窗左右都留在视口内，宽度不小于 320px。
13. **[VIDEO-13]** 详情页弹窗播放时点相关影片换页，然后关闭皮肤。预期：换页后弹窗消失；关闭皮肤后控制台执行 `document.getElementById('emby-detail-video-pop')` 与 `document.getElementById('emby-df-preview')` 都返回 `null`。
14. **[VIDEO-14]** 验证短视频并发合流与暂态超时不写永久负缓存（`#123`、`#124`）：（a）在取流未完成前快速移出并回到同一张卡片或在卡片与详情页视频按钮之间同时请求同一番号，确认只发一组双源请求、完成后共用同一 Blob URL 不泄漏；（b）模拟请求超时、断网或 5xx/429 后首次显示静态封面/无片段提示，恢复网络并等待延迟再次悬停同一番号能重新发起取流并成功播放（仅两路均为明确 404/空响应时写永久负缓存）。
15. **[VIDEO-15]** 验证 `#212` 与 `d.surrit.com` 预览源：一源先返合格视频后另一路在途请求被中止；`dfVideoCache` 达到 40 条淘汰上限时若队首片段正在 `#emby-df-preview .dfp-video` / `#emby-detail-video-pop .edv-video` 播放中，跳过该地址而不死循环或黑屏断播；悬停 MGS 素人或常规番号（如 `MAAN-720`、`MSAJ-022`）时，`d.surrit.com` 与 10 秒超时允许慢速冷缓存卡片正常加载预览，且原生「存入清單」弹窗 `#modal-save-list .modal-card-body label.checkbox` 保持深色可读文字。

### 高清预告片与 javspyl

本子系统的请求由脚本管理器发出（见通用说明第 4 条），以下步骤以界面表现为准。

1. **[TRAILER-01]** 打开一部 DMM 有售的有码影片详情页。预期：预览栏标题「預覽圖 / 預覽影片」右侧、视频按钮之后有 `full_hd` 图标按钮。在插件管理关闭「多源高清预告片解析」，再重新开启。预期：关闭后按钮消失，开启后恢复。
2. **[TRAILER-02]** 点这个按钮。预期：线路条陆续出现「JAVDB 官方预告片」（预览栏有原生预告时）、DMM 猜测线路和「DMM/FANZA 1080p」等已验证线路，已验证线路按画质从高到低排在前面，最后一条是标签为「在线」的「javspyl 在线解析」；自动开始播放一条可用的直连线路；徽标显示「N 线路 · M 已验证」；线路圆点陆续变成可用或不可用。
3. **[TRAILER-03]** 手动选择另一条可用线路（如「DMM HLS 自适应 (m3u8)」）。预期：正常播放，底栏显示线路名、分辨率与时长。关闭弹窗后重新打开。预期：自动选中这条线路。
4. **[TRAILER-04]** 在 MP4 线路点「下载」。预期：按钮显示百分比，完成后保存 `.mp4`；下载中再点一次即取消。在 HLS 线路点「下载」。预期：得到 `.ts` 文件（分片为 fMP4 的清单得到 `.mp4`）。
5. **[TRAILER-05]** 播放到中途关闭弹窗，10 分钟内重新打开。预期：线路几乎立即出现，从关闭时的位置继续播放。
6. **[TRAILER-06]** 手动选择「javspyl 在线解析」，在嵌入页内点一个链接。预期：播放区换成 javspyl 页面，下载按钮不可用，画中画按钮隐藏，底栏「新标签打开」链接指向 `https://javspyl.eu.org/{番号}`；点嵌入页内的链接时 JAVDB 页面不跳转。
7. **[TRAILER-07]** 打开一部预览栏没有原生预告的 FC2 作品详情页，打开弹窗。预期：解析结束后自动切到 javspyl，「新标签打开」链接保留完整的 `FC2-PPV-…` 番号。
8. **[TRAILER-08]** 打开一本道作品（番号形如 `010121_001`）的弹窗。预期：线路中有「一本道直链 720p」和「一本道直链 480p」，javspyl 链接里的 `_` 保持原样。
9. **[TRAILER-09]** 在访问不到 DMM 的网络下，打开一部预览栏没有原生预告的有码作品的弹窗。预期：猜测线路逐条失效后自动切到 javspyl。
10. **[TRAILER-10]** 播放中点相关影片换页。预期：弹窗消失，声音停止。关闭皮肤后在控制台执行 `document.getElementById('emby-hd-trailer-modal')`。预期：返回 `null`。
11. **[TRAILER-11]** 在脚本管理器后台页检查网络请求头，并分别在开发者工具检查 DMM 线路、无码直连（如一本道）与短视频预览 DOM。预期：`probeUrl`、`GMHlsLoader` 与 `downloadRouteMedia` 只在目标命中 `dmm.com` / `dmm.co.jp` 时附带 `Referer: https://www.dmm.co.jp/`，非 DMM 线路与探测均不携带伪造 `Referer`；`#jhsTrVideo` 与 `.dfp-video` 不带无效的 `referrerpolicy` 属性，仅 `#jhsTrEmbed` 保留 `referrerpolicy="no-referrer"`。
12. **[TRAILER-12]** 验证直连失败切入 javspyl 的诊断横幅与分来源缓存（`#145`、`#174`）：（a）在无法直连 DMM 且无原生预告的环境下触发自动回退 javspyl，在 classic / glass / liquid 三套视觉风格下确认 `#jhsTrDiagBar` 显示具体原因（限流/地区/网络异常/未收录）与建议并支持点击 `×` 收起，有存活直连而手动点击 javspyl 时不出现横幅，切回任意视频线路时横幅自动消失；（b）在含 JAVDB 原生预告的详情页先令 DMM 请求临时失败并打开预告弹窗，关闭后恢复 DMM 访问并在 10 分钟内重开，确认 DMM 重新解析并补出已验证的 DMM 高清线路（不被原生预告写进同一缓存锁死）。
13. **[TRAILER-13]** 验证 `#186`、`#146`、`#144`：（a）已登录态打开带有 `#preview-video-box video[data-url="/v/{slug}/preview_url"]` 的详情页（如 `/v/0R7e60`），确认加载页面与仅悬停 `full_hd` 按钮时不发 `/preview_url` 请求；点击打开播放器后 Network 出现同源 `GET /v/{slug}/preview_url`，线路栏出现并可正常播放「JAVDB 官方预告片」HLS 线路；退出登录后重开播放器不请求 `/preview_url`；（b）在该「JAVDB 官方预告片」AES-128 加密 HLS 线路（或其他 `#EXT-X-MAP` / `AES-128` 线路）点击「下载」，确认经 Web Crypto 解密并输出可正常播放的视频文件（`.ts` 或含 `#EXT-X-MAP` 时 `.mp4`），遇到不支持的加密方式时弹出清晰中文错误提示而不保存损坏文件；（c）切至「javspyl 在线解析」并点击嵌入页内部，确认底栏明确提示跨域 iframe 会拦截 `Esc`、右上角 `#jhsTrClose` 高亮 `.is-embed-focus`，点击 `×` 或弹窗外遮罩立即关闭且解绑 `blur`/`focus` 监听。
14. **[TRAILER-14]** 验证 `#211`：`.m3u8` 探测等待 `onload` 校验 `#EXTM3U`；多批线路渐进到达时前批探测结果仍按 URL 正确刷新圆点；HLS 连续遇两次 `MEDIA_ERROR` 后自动转入 `handleRouteFailure`；下载 HLS 分片遇单个分片 5xx 时立即中止同组兄弟分片；打开 `HdTrailerService` 与切换皮肤关闭画廊灯箱后均清理全部监听（含 `[GALLERY-12]` 画廊灯箱 `closeGalleryLightbox` 解绑 `window` 拖动监听）。

### 磁力验车

1. **[MAGNET-01]** 打开一个有磁力的详情页，在控制台执行 `document.querySelectorAll('.jhs-verify-btn').length`，等几秒再执行一次。预期：每条磁力行的「下載」后有一个蓝色描边小按钮「在线验证」；结果等于带磁力的行数，两次数量相同。
2. **[MAGNET-02]** 点某行的「在线验证」，加载中连点几次。预期：按钮显示加载状态，随后只弹出一个全屏弹窗，显示截图、资源名、「N 个文件」、「大小 …」和 `1 / N`。
3. **[MAGNET-03]** 在弹窗里依次点左右箭头、点缩略图、按 `ArrowLeft` / `ArrowRight`。预期：大图和序号同步切换，到末张后回到第一张。再分别用 ×、点遮罩空白处、`Esc` 关闭。预期：弹窗消失。
4. **[MAGNET-04]** 打开开发者工具的 Network 面板并勾选 Disable cache，再打开一次弹窗，查看大图和缩略图请求。预期：请求头里没有 `Referer`。
5. **[MAGNET-05]** 多次打开、关闭弹窗后，在 Chrome 控制台执行 `getEventListeners(document).keydown.length`。预期：数量不随开关次数增长。
6. **[MAGNET-06]** 5 分钟内再次点同一行的「在线验证」。预期：弹窗几乎立即打开。
7. **[MAGNET-07]** 对一条冷门磁力点「在线验证」。预期：弹窗显示「暂无验车截图」以及资源名、文件数和大小，没有大图、箭头和缩略图条，序号为 `0 / 0`。
8. **[MAGNET-08]** 断开本机网络后点「在线验证」。预期：出现以「Whatslink 验车失败」开头的提示，按钮恢复可点，「複製」「下載」照常工作。
9. **[MAGNET-09]** 关闭皮肤，刷新详情页，确认磁力行保持原生结构且没有 `.jhs-verify-btn` 按钮，「複製」「下載」照常工作；再开启皮肤打开 Whatslink 验车弹窗后直接点左下角开关关闭皮肤。预期：关闭态下不注入 `.jhs-verify-btn`（`#127`）；关闭皮肤瞬间 `WhatslinkVerifier.close()` 立即移除 `.jhs-whatslink-overlay` 并解绑 `document` 的 `keydown` 监听（`#170`），不再影响原生页面按键。
10. **[MAGNET-10]** 在网络错误或请求被拦截触发 `GM_xmlhttpRequest.onerror` 时点击「在线验证」（`#125`）。预期：Toast 提示显示清晰中文异常说明（如「Whatslink 验车失败: 网络请求异常…」），不出现 `[object Object]`。
11. **[MAGNET-11]** 验证 `#128` 磁力验车插件开关：在详情页打开设置中心「插件管理」，关闭「磁力在线验车」（`magnetVerify`），再重新开启。预期：关闭瞬间移除页面上所有 `.jhs-verify-btn` 按钮并关闭已打开的 Whatslink 弹窗；刷新详情页不再注入按钮；重新开启后立即在当前磁力行补回「在线验证」按钮。

### 预览画廊收藏

1. **[GALLERY-01]** 打开有剧照的详情页，点开一张剧照。预期：右上角出现「收藏此图」。点这个按钮，翻到下一张再翻回来，然后再点一次。预期：点击后变为「已收藏 ✓」；下一张显示「收藏此图」，翻回来仍是「已收藏 ✓」；再点一次恢复「收藏此图」。
2. **[GALLERY-02]** 收藏一张剧照后，按通用说明第 5 条打开收藏库的 `gallery` 表。预期：新记录的 `id` 是「地址里的影片 ID + `|` + 以 `/` 开头的图片路径」，`id`、`previewUrl`、`coverUrl` 都不含 `https://` 或 `blob:`。开启「JAVDB 无水印封面」时收藏的记录同「图床、相对路径、无水印封面与图片降级」第 7 步。
3. **[GALLERY-03]** 找一部预览区第一项是预告片的影片，从预告片项打开灯箱。预期：按钮不显示。切到剧照帧。预期：按钮出现，状态正确。收藏后切回预告片帧，再切回这张剧照。预期：在预告片帧按钮隐藏；切回剧照后显示「已收藏 ✓」。
4. **[GALLERY-04]** 在详情页点任一 `magnet:` 链接（系统弹出打开外部程序的提示时取消），再点开剧照。预期：按钮正常出现。
5. **[GALLERY-05]** 从详情页点普通链接整页跳走，按浏览器后退回到详情页，再点开剧照。预期：按钮正常出现。
6. **[GALLERY-06]** 在灯箱里点 Fancybox 的全屏按钮。预期：按钮仍可见、可点击；在独立窗口的开发者工具里执行 `document.fullscreenElement.contains(document.getElementById('efav-gallery-collect'))`，结果为 `true`。退出全屏后执行 `document.getElementById('efav-gallery-collect').parentElement === document.body`。预期：结果为 `true`。
7. **[GALLERY-07]** 关闭灯箱。预期：按钮隐藏，`saved` 样式复位。在首页和列表页浏览。预期：始终不出现这个按钮。
8. **[GALLERY-08]** 收藏几张剧照后打开首页「预览画廊」标签，在画廊灯箱里取消其中一张；刷新详情页，再点开这张剧照。预期：按钮显示「收藏此图」。
9. **[GALLERY-09]** 关闭皮肤后刷新详情页，不打开灯箱并滚动页面，再打开原生灯箱；另外在开启皮肤并加载详情页后点击左下角开关关闭皮肤再打开原生灯箱。预期：关闭态刷新及运行时关闭皮肤后均通过 `FAVUI.teardownGalleryCollect()` 停止轮询、断开 `fbObserver` 并移除 `#efav-gallery-collect`，页面和原生灯箱上不再出现「收藏此图」按钮，重新开启皮肤后功能恢复。
10. **[GALLERY-10]** 模拟 `dbAllGallery()` 延迟加载或失败，在详情页灯箱和收藏面板画廊灯箱点击收藏按钮。预期：`galleryState` 为 `'loading'` 时显示加载态且不写入库、为 `'error'` 时显示 `.is-error` 重试态，点击重试后就绪并按当前实际停驻的大图 ID 刷新按钮状态，连点不并发乱写；对库中已存在的同键剧照记录执行收藏写入前复核 `dbGetGallery(id)`，不覆盖原有条目时间与附加元数据（classic、glass、liquid 三套风格下 `.is-loading` 与 `.is-error` 按钮均清晰可读）。
11. **[GALLERY-11]** 验证 `#6` 跨标签页实时同步：同时打开两个同源 `javdb.com` 标签页（A、B）。在 A 页灯箱收藏/取消收藏一张剧照，并修改/删除一部作品及演员的备注；不刷新 B 页，观察 B 页的详情页灯箱按钮、收藏夹面板卡片备注、详情页作品备注按钮及「预览画廊」标签页。预期：B 页自动收到 `BroadcastChannel` 广播，灯箱收藏按钮状态、画廊网格与收藏夹备注内容均无需刷新即同步更新。
12. **[GALLERY-12]** 验证 `#214`：在首页「预览画廊」标签中点击卡片或全量图片（`.efav-gc-card img` / `.efav-gc-allimg`）打开灯箱 `#efav-gallery-lb.show`，缩放拖拽并关闭灯箱或直接点左下角皮肤开关关闭皮肤时，`FAVUI.closeGalleryLightbox()` 自动收起灯箱并解绑 `window` 级拖动与 `keydown` 监听；按下 `Esc` 关闭灯箱时不冒泡穿透关闭上层弹窗。
