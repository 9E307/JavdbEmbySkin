# 网络调度：两层合并与原始终端

本文描述当前调用路径，不把 [ADR-0035](../adr/0035-two-layer-request-coalescing.md) 展开成新的规则集。启动时先保存 `__gmRawXhr`，再尝试把 `GM_xmlhttpRequest` 换成 `__gmWrapped`；因此 raw 调用绕开的不是 GM 能力本身，而是当前包装层的合并和 memo。

```text
gmHttp.request
  → __buildNetDedupeKey → embyNetRun（Promise 单飞；429/503 退避）
  → netTimeoutRace → gmHttpRawRequest
  → GM_xmlhttpRequest / __gmWrapped → __gmRawXhr
        └─ GM 不可用时退回页面 fetch，没有下层 GM 合并
直接 GM_xmlhttpRequest ────────────→ __gmWrapped → __gmRawXhr
HdTrailerService.gmReq / probeUrl / GMHlsLoader / downloadRouteMedia
JavdbAppCoverService ───────────────────────────→ __gmRawXhr（旁路）
```

## 键不是“URL + headers”

- `__gmHeaderSig` 只摘取 `Range`、`Authorization`、`JDSignature`、`User-Agent`、`Accept`、`Cookie`：头名转小写后排序，值不转小写；`User-Agent` 最多取前 256 个字符，其余最多 64 个。
- 下层 `__gmWrapped` 仅给无流式回调、无 Range、无 Authorization 的 GET 建键：`method + URL + 显式 responseType + anonymous 标记 + headerSig`。`blob` 与 `arraybuffer` 可以各自按同键做在途合并，但和文本不互并。
- 上层 `__buildNetDedupeKey` 的键是 `GET + URL + anonymous 标记 + headerSig`，**不含 responseType**；`gmHttp` 默认读取 `responseText`，并不提供这条 API 的二进制响应通道。
- 上层遇到非 GET、外部 `signal`、Range、Authorization 或 `__gmMemoExclude` 命中时返回 `null`。排除名单只关闭上层键与下层 memo，同键普通 GET 在下层仍可做在途合并。
- 五分钟 memo 只保存下层非二进制且响应体长度不超过 `__gmMemoMaxLen`（`512 * 1024` 字符）的 2xx 响应；二进制只允许在途合并，不能进入 memo（避免 6.5MB `Filetree.json` 等大型清单常驻备忘）。memo 有容量上限，按插入顺序淘汰，命中后异步投递同一响应对象；底层 `__gmRawXhr` 同步抛错时 `finish('error', err)` 立即清理 `__gmGetInFlight`。

## 各调用形态的实际语义

| 形态 | 在途合并 | memo | Promise 单飞 | retry | abort | 路径与原因 |
|---|---|---|---|---|---|---|
| 普通 GET | 同下层键可 | 非二进制成功响应可 | `gmHttp` 可；直接 GM 无 | `gmHttp` 仅 429/503；直接 GM 无 | 合并句柄按订阅者计数，最后一人取消才中止底层 | 常规包装路径 |
| Range | 否 | 否 | 否 | 经 `gmHttp` 仍有 429/503；直接 GM 无 | 自己的底层句柄 | 分片区间不能拿其他请求的响应 |
| Authorization | 否 | 否 | 否 | 经 `gmHttp` 仍有 429/503；直接 GM 无 | 自己的底层句柄 | 鉴权身份不跨调用共享 |
| Cookie / 匿名差异 | 同值、同匿名标记才可 | 与普通文本 GET 相同 | Cookie 参与上层键 | 仅 `gmHttp` 的 429/503 | 仍按所在合并组隔离 | `gmHttpRawRequest` 已转发 `anonymous: true`（`fetch` 回退对应 `credentials: 'omit'`），`gmHttp.get` 支持第三参数 `opts` 透传；无需重试与单飞的匿名请求仍可直接调 `GM_xmlhttpRequest` |
| 带 `signal` | 下层仍可 | 下层仍可 | 否 | 仅 429/503 | signal 取消自己的订阅句柄，其他订阅者不受影响 | signal 只禁止上层 Promise 合并，fetch 回退自带超时与外部 `AbortController` |
| 流式回调 | 否 | 否 | 不经 `gmHttp` | 无 | 自己的底层句柄 | `onprogress` / `onreadystatechange` 需要独立事件流，直接 raw |
| `downloadRouteMedia` | 否 | 否 | 否 | 否 | 下载 signal 直接 abort 当前底层请求 | 实际用 `__gmRawXhr`；整段 arraybuffer、进度回调及 HLS 分片由下载器自行管理 |
| 普通 `HdTrailerService.gmReq` | 否 | 否 | 单次 HTTP 无 | 否 | 自有 signal 与句柄 | 普通解析同样 raw；番号级分享属于 `resolve.inFlightMap`，线路结果另由 `resolveCache` 管理 |

`embyNetRun(null, worker)` 不登记 Promise，却仍执行 worker；因此“旁路单飞”不等于“自动禁用重试”。重试最多三次尝试，仅判定精确状态码 `429`/`503`（无 `status` 时仅匹配 `^HTTP\s+(?:429|503)\b` 前缀，不做泛子串匹配以免含 `-429`/`-503` 的番号误触），不把 401、403、超时或一般网络错误纳入退避；TOP250 评分补抓队列 `processScoreQueue` 与详情同步 `syncTop250Details` 另共享 5 分钟 `topSyncCooldown` 冷却窗口，任一端遇 429、403 或 Cloudflare 挑战即同时制动。Range 和流式仅出现在特定探测、loader、下载路径，不能拿来解释普通 `HdTrailerService.gmReq`：后者选择 raw，是因为它已有渐进通知、番号级 `inFlightMap` 和独立 `resolveCache`，不需要把解析页纳入全局文本 memo 或通用重试。

`Referer`、`Origin`、`User-Agent` 等头由调用方提供并承担适用域名判断，调度层只透传，不统一添加或改写。`probeUrl` 的 1 字节 Range、短时探测以及 HLS loader 的 Referer 都属于调用方策略，不是调度器自动行为。

## 取消与误合并边界

- 合并句柄 abort 只取消本订阅者；仍有订阅者时底层继续。memo 句柄 abort 只取消本次回调投递，不撤销早已完成的底层请求。直接 raw 没有这层隔离，但它也没有共享订阅者。
- `netTimeoutRace` 只是墙钟 Promise 竞争，不附带 abort；调用方看到超时后，底层仍可能完成并写下层 memo。需要真正撤销网络时要使用 signal 或保存句柄。
- 下层只转发固定选项；键外选项及其他回调以首个订阅者的底层请求为准。任何影响响应却未进入 `__gmHeaderSig` 的头（例如 `Referer`）、被截断后同值的签名，或未转发的选项，都可能让后到者拿到首到者的语义，文本 memo 还会继续复用该结果。

验证入口：浏览器 checks「[网络调度层](../agents/browser-checks.md#网络调度层)」，以及[高清预告片与 javspyl](../agents/browser-checks.md#高清预告片与-javspyl) 中的线路探测、播放与下载步骤。
