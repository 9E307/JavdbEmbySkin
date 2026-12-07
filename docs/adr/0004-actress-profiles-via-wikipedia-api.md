# 女优资料以维基 MediaWiki Action API 为主，失败时回退条目 HTML

年龄、身高、三围和现役/引退状态 JAVDB 页面不提供，实体悬浮卡改从日文、中文维基百科取得，主路径走 MediaWiki Action API 并带 `origin=*`，失败时由 `_fetchWikiDoc` 抓取条目 HTML 作为退路。维基百科是公开、长期可用的服务；`origin=*` 是它官方支持的匿名跨域方式，`GM_xmlhttpRequest` 不可用、请求退回原生 `fetch` 时也不会被 CORS 拦截。

## 备选方案

- **第三方整理的女优资料静态仓库**（如 `lesspem/JAV_info`）：仓库不受本项目控制，删库后整个功能失效。
- **以抓取维基条目 HTML 为主路径**：条目页不带 CORS 头，原生 `fetch` 失败时被浏览器拦截。

## 后果

- 维基的重定向和跨语言链接同时是别名表的来源，这张表还用于 Gfriends 头像匹配和收藏女优判断；换资料来源会连带影响这两处。
- 别名只在查询资料时学到，头像匹配本身不发请求，所以改名演员的 Gfriends 头像可能要等她的资料被查过一次才能匹配上。
- 日文与中文 `opensearch` 模糊检索结果均须经过 `_isWikiTitleCandidateMatch`（消歧义后缀去除与简繁异体折叠比对）及 `_isActressWikiBody` 正文关键词校验后，才采纳资料或写入 `recordAliasGroup`，防止同名非女优条目污染别名组。
- 网络、HTTP 429/5xx 等异常在底层直接抛错而不作为明确缺失返回 `null`，`getActressData` 仅在无请求错误时写入 `_miss` 负缓存，遇错时保留已过期的正缓存。
