# 短视频预览经匿名脚本请求下载成 Blob 再播放，fourhoi 一路附带 missav.ai 的 Referer

预览片段来自两个公开 CDN：123AV 把 MP4 以 `.png` 扩展名和 `Content-Type: image/png` 返回，且其节点部分响应（包含 404/403 等无片段响应）不附带 `Access-Control-Allow-Origin` 头，页面原生 `fetch` 会被浏览器 CORS 策略直接拦截并丢弃真实 HTTP 状态码，导致无法区分明确无源与瞬时网络异常；fourhoi 按 `Referer` 做防盗链，来源为 javdb.com 时返回 403，而页面 `fetch` 不能把 `Referer` 设成跨域地址。因此两路都优先经 `GM_xmlhttpRequest` 以匿名方式（`anonymous: true`，不携带用户 Cookie）下载为 `arraybuffer` 并重包成 `video/mp4` 类型的 Blob，再用 Blob URL 播放；其中 fourhoi 一路额外发送 `Referer: https://missav.ai/` 以通过防盗链检查。

## 备选方案

- **把 CDN 地址直接赋给 `<video src>`**：123AV 的 `image/png` 响应无法解码；fourhoi 在部分 Chromium 环境下即使设了 `referrerpolicy` 仍会带上 javdb.com 的 `Referer`，被 403。
- **123AV 路保留页面原生 `fetch`**：缺少 CORS 响应头时不仅无法播放，还会统一落成 `TypeError: Failed to fetch`，使无片段影片绕过负缓存并在每次悬停时重复触发请求。

## 后果

- 每个片段整段进入页面内存，所以 `dfVideoCache` 有条数上限，Blob URL 由 `trimVideoCache` 统一回收。
- 两路二进制请求同样接受网络调度层对同键在途 GET 的并发合流（但不进五分钟正文备忘）；脚本管理器不提供 `GM_xmlhttpRequest` 时回退不带 Cookie 与来源页的页面 `fetch`（`credentials: 'omit'`），此时受限于站点 CORS 与防盗链策略。
