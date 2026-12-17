# 短视频预览经匿名脚本请求下载成 Blob 再播放，MissAV 源站路由至 d.surrit.com

预览片段来自两个公开 CDN：123AV（`icdn.123av.me`）把 MP4 以 `.png` 扩展名和 `Content-Type: image/png` 返回，且其节点部分响应（包含 404/403 等无片段响应）不附带 `Access-Control-Allow-Origin` 头；MissAV（现使用 `d.surrit.com`，替代已失效返回 `AccessDenied` 的旧域名）同样不附带 `Access-Control-Allow-Origin` 头，部分镜像或防盗链场景下页面 `fetch` 会被浏览器 CORS 策略拦截并丢弃真实 HTTP 状态码，导致无法区分明确无源与瞬时网络异常，也无法在无 CORS 下跨源设定 `Referer`。因此两路都优先经 `GM_xmlhttpRequest` 以匿名方式（`anonymous: true`，不携带用户 Cookie）下载为 `arraybuffer` 并重包成 `video/mp4` 类型的 Blob，再用 Blob URL 播放；其中 MissAV 一路额外发送 `Referer: https://missav.ws/`。

## 备选方案

- **把 CDN 地址直接赋给 `<video src>`**：123AV 的 `image/png` 响应无法解码；直接赋值 `<video src>` 或回退页面 `fetch` 时部分 Chromium 环境下仍会携带 `javdb.com` 的 `Referer`，且缺乏 CORS 响应头时无法区分 404 与暂态错误。
- **123AV 路保留页面原生 `fetch`**：缺少 CORS 响应头时不仅无法播放，还会统一落成 `TypeError: Failed to fetch`，使无片段影片绕过负缓存并在每次悬停时重复触发请求。

## 后果

- 每个片段整段进入页面内存，所以 `dfVideoCache` 有条数上限，Blob URL 由 `trimVideoCache` 统一回收。
- 两路二进制请求同样接受网络调度层对同键在途 GET 的并发合流（但不进五分钟正文备忘）；脚本管理器不提供 `GM_xmlhttpRequest` 时回退不带 Cookie 与来源页的页面 `fetch`（`credentials: 'omit'`），此时受限于站点 CORS 与防盗链策略。
