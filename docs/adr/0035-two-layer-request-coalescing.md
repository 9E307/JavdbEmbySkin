# 网络调度分两层：包装 GM_xmlhttpRequest 做在途合并与备忘，gmHttp 做 Promise 单飞与重试

详情页和列表页的多个模块会同时或在几秒内重复请求同一地址，其中一部分用 `gmHttp` 的 Promise 接口，另一部分以回调方式直接调用 `GM_xmlhttpRequest`。脚本启动时把 `GM_xmlhttpRequest` 重新赋值为包装函数：并发的同键 GET 共用一个底层请求，每个调用方拿到 `makeSubHandle` 生成的引用计数句柄，文本成功响应记入 `__gmMemo` 短时备忘，二进制只参与在途合并；`gmHttp.request` 再经 `embyNetRun` 按键共享 Promise，只对 429/503 退避重试。需要绕开这一层的线路直接调用启动时保存的原始函数 `__gmRawXhr`。合并键和旁路的完整矩阵见 `docs/design/network-scheduler.md`。

## 备选方案

- **只在 `gmHttp` 一层合并**：直接调用 `GM_xmlhttpRequest` 的磁力验车、片源检测和短视频预览既得不到合并，也没有备忘。
- **只按 URL 合并**：`Range`、`Authorization`、`Cookie`、`Accept` 等请求头不同时响应不同。所以合并键是 URL 加请求头签名 `__gmHeaderSig`，带凭据和分片的请求旁路。
- **把底层请求句柄直接交给所有订阅者**：任一调用方 `abort()` 都会中断其他调用方在等的请求。

## 后果

- 包装靠给标识符重新赋值；赋值失败时改写 `window.GM_xmlhttpRequest`，这时脚本里直接写的 `GM_xmlhttpRequest(...)` 能否拿到包装函数，取决于脚本管理器注入 GM 接口的方式。
- 合并路径只转发固定的一组选项，合并键以外的选项和请求头以第一个订阅者为准。
- 必须拿到新结果的 GET 要靠 `__gmMemoExclude` 或 URL 时间戳避开备忘。
