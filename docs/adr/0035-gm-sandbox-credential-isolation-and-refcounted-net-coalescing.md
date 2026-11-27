# ADR-0035: 敏感凭据油猴沙箱隔离存储、宿主明文自愈擦除与引用计数在途请求合并加固 (v7.7.2)

* **状态**: 已采纳 (Accepted)
* **日期**: 2026-11-27
* **关联版本**: `v7.7.2`
* **关联模块**: `secretGet` / `secretSet` / `secretRemove`, `NetScheduler` (`__gmGetInFlight`, `__gmMemo`, `__gmHeaderSig`, `__buildNetDedupeKey`, `embyNetRun`), `Top250ViewManager`, `CloudSync`, `FAV`

---

## 1. 背景 (Context)

在审视 `v7.7.1` 的云端同步与底层网络调度实现时，识别出两项需要从根源收敛的安全与并发隐患：

1. **宿主 `localStorage` 明文滞留高权限凭据的暴露面**：
   * 历史版本将用户的 GitHub / Gitee 个人访问令牌（`javdb_git_token`）、WebDAV 应用密码（`javdb_webdav_pass`）及移动端鉴权凭证（`jhs_appAuthorization`）与普通 UI 配置一同存放在网页宿主的 `window.localStorage` 中。
   * 由于 `localStorage` 对当前源站（含镜像站脚本、广告统计脚本或潜在的同源 XSS 载荷）完全透明可读，一旦镜像站前端环境被污染，攻击者可直接枚举读取用户的私有云盘与代码仓库读写令牌。
2. **在途 GET 请求共享句柄误杀与异构请求碰撞**：
   * `v7.6.3` 引入的 `__gmGetInFlight` 仅以 `'GET ' + url` 作为合并键，并将同一个底层 `GM_xmlhttpRequest` 原始句柄直接返回给所有并发订阅者：
     * **取消级联误杀**：当两个模块（如悬停预览与详情组件）并发请求同一资源，若其中一个组件因光标移出调用 `.abort()`，会直接掐断底层物理连接，导致另一个仍在等待的订阅者无辜失败；
     * **异构参数与流式请求混用**：同一 URL 在不同 `responseType`（文本 vs `blob`）、不同内容协商/签名头（`Accept`、`jdSignature`、`Range`、`Authorization`）或挂载了流式钩子（`onprogress` / `onreadystatechange`）时若共享响应，会导致数据格式错乱或绕过鉴权隔离；
     * **`403` 盲目重试放大风控**：`embyNetRun` 原先对 `HTTP 403` 同样执行 3 次退避重试，而 `403` 绝大多数属于权限拒绝（如 WebDAV 凭证无目录权限）或 Cloudflare WAF 拦截，重复撞击只会拖慢错误反馈并加剧风控封禁。

---

## 2. 决策与架构设计 (Decision)

### 2.1 敏感凭据油猴沙箱隔离与单向自愈迁移 (`secretGet` / `secretSet` / `secretRemove`)
1. **双层物理分域存储**：
   * 非敏感界面偏好（主题、布局、字号、仓库名、WebDAV 地址）继续保留在同步高速的宿主 `localStorage`；
   * 三项高危授权凭据（`javdb_git_token`、`javdb_webdav_pass`、`jhs_appAuthorization`）全链路收敛至统一门面函数 `secretGet` / `secretSet` / `secretRemove`，优先落盘至油猴扩展隔离存储 `GM_setValue('jhs_sec_' + key, val)`，页面普通脚本无法跨越沙箱访问。
2. **启动即刻迁移与残留擦除**：
   * 脚本注入启动阶段立即遍历 `SECRET_CREDENTIAL_KEYS` 执行一次 `secretGet(k)`：若检测到历史版本遗留在 `localStorage` 中的明文值，自动迁移写入 `GM_setValue` 并立即调用 `localStorage.removeItem(key)` 彻底抹除宿主侧残留，无需等待用户手动打开设置面板才触发迁移。
3. **无 GM 环境平滑回退与备份脱敏联动**：
   * 通过 `hasGmSecretStore()` 检测运行环境：仅在确认 `GM_getValue` 与 `GM_setValue` 均可用且写入成功时才清理 `localStorage`，在纯浏览器自动化测试环境中无损回退 `localStorage`；
   * 全量备份导出（`collectAllConfig`）与恢复（`restoreAllConfig`）、抽屉安全登出（`.emby-logout-action`）、`Top250ViewManager` 令牌读写及设置中心动态挂载全部切入该沙箱通道，且恢复配置时对空串凭据施加非空保护，避免残缺配置覆盖本地既有密钥。

### 2.2 引用计数在途合并、多维签名键与退避策略收敛 (`NetScheduler`)
1. **订阅者引用计数 `abort()` 隔离 (`makeSubHandle`)**：
   * 不再向调用方暴露底层 `entry.raw`，而是为每个并发订阅者生成独立代理句柄；
   * 单个订阅者调用 `.abort()` 时仅标记自身 `sub.cancelled = true` 并触发其本地 `onabort` / `onloadend` 回调；唯有当 `entry.subs` 中所有订阅者全部取消（`!anyAlive`）时，才真正调用 `entry.raw.abort()` 释放底层网络连接。短期备忘（`__gmMemo`）异步投递阶段同样支持取消拦截。
2. **多维去重键与直通旁路 (`__gmHeaderSig` + `__buildNetDedupeKey`)**：
   * 合并键纳入 `responseType`、`anonymous` 标志以及规范化关键请求头摘要（`range`、`authorization`、`jdsignature`、`user-agent`、`accept`、`cookie`）；
   * 凡携带流式监听（`onprogress` / `onreadystatechange`）、`Range` 分片头、自定义 `Authorization` 鉴权头或外部 `AbortSignal` 的请求，一律旁路合并与 5 分钟备忘缓存，直通底层请求。
3. **仅针对瞬时过载退避重试 (`429 / 503`)**：
   * 将 `embyNetRun` 自动退避条件由 `/429|403|Rate limit|Too Many/i` 收敛为 `/429|503|Rate limit|Too Many|Service Unavailable/i`，让 `403` 鉴权错误或防火墙拦截即时快速失败并反馈给用户。

---

## 3. 结果与权衡 (Consequences)

* **正向收益**：
  * 彻底消除宿主页面 `localStorage` 明文存储第三方云同步密码与令牌的安全隐患，老用户升级后零感知自动完成静默迁移；
  * 根治并发场景下单一组件取消请求连带杀死其他组件共享请求的竞态缺陷，同时严格落实 `ADR-0033` 对带鉴权头及异构响应类型的隔离契约；
  * WebDAV 权限校验失败（`403`）与站点 WAF 拦截不再空转重试 3 次，响应反馈更干脆且降低触发远端封禁的概率。
* **边界与约束**：
  * 凭据迁入油猴 `GM_*` 存储后，用户在浏览器F12控制台直接查看宿主 `localStorage` 将不再看到这三项键值（需在油猴脚本管理器的“存储”页签或通过脚本设置界面查看/导出），这是预期内的安全隔离表现。
