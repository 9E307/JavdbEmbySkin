# DMM 的 HLS 预告用 hls.js 加 GM_xmlhttpRequest 自定义 loader 播放

DMM 媒体 CDN 按 `Referer` 做防盗链；桌面 Chromium 的 `<video>` 不支持 HLS，页面 `fetch` 既过不了跨域清单和分片的 CORS，也不能把 `Referer` 设成跨域地址。因此 HLS 线路由 hls.js 播放，`GMHlsLoader` 实现它的 loader 接口，经 `GM_xmlhttpRequest` 获取清单和分片；URL 属于 `dmm.com` / `dmm.co.jp` 时加 `Referer: https://www.dmm.co.jp/`，即这些媒体所属的站点，用来通过防盗链检查。

## 备选方案

- **把 `.m3u8` 直接交给 `<video>`**：桌面 Chromium 不支持 HLS，跨域清单和分片还会被 CORS 与防盗链拦截。

## 后果

- `probeUrl`、`GMHlsLoader` 与 `downloadRouteMedia` 共用 `isDmmMediaUrl` 判断（仅允许 `dmm.com` / `dmm.co.jp` 及其子域名），确保只有 DMM 媒体请求携带 `Referer: https://www.dmm.co.jp/`，不把伪造 `Referer` 发给无码厂商或其他直连线路；三者同时仅对同源地址携带站内会话，外站请求一律保持 `anonymous: true`。
- `downloadRouteMedia` 经 `parseHlsMediaPlaylist` 解析 `#EXT-X-MEDIA-SEQUENCE`、`#EXT-X-MAP`（合并初始化分片并输出 `.mp4`）、`#EXT-X-BYTERANGE` 与 `#EXT-X-KEY`：标准 `AES-128` 加密流采用浏览器原生 Web Crypto（`AES-CBC`）解密，不引入外部解密库；遇到 `SAMPLE-AES` 等暂不支持的加密方式时直接报错中止。
- 取不到 hls.js 而浏览器原生支持 HLS 时，地址直接交给 `<video>`，这时请求不带这个 `Referer`。
