# 短视频预览先下载成 Blob 再播放，fourhoi 一路经油猴接口带 missav.ai 的 Referer

预览片段来自两个公开 CDN：123AV 把 MP4 以 `.png` 扩展名和 `Content-Type: image/png` 返回，直接交给 `<video>` 会解码失败；fourhoi 按 `Referer` 做防盗链，来源为 javdb.com 时返回 403，而页面 `fetch` 不能把 `Referer` 设成跨域地址。因此两路都先下载成 `video/mp4` 类型的 Blob，用 Blob URL 播放；fourhoi 一路经 `GM_xmlhttpRequest` 发送 `Referer: https://missav.ai/`，即这个 CDN 所服务的发布站，以通过防盗链检查。

## 备选方案

- **把 CDN 地址直接赋给 `<video src>`**：123AV 的 `image/png` 响应无法解码；fourhoi 在部分 Chromium 环境下即使设了 `referrerpolicy` 仍会带上 javdb.com 的 `Referer`，被 403。

## 后果

- 每个片段整段进入页面内存，所以 `dfVideoCache` 有条数上限，Blob URL 由 `trimVideoCache` 统一回收。
- 脚本管理器不提供 `GM_xmlhttpRequest` 时，fourhoi 一路退回不带 `Referer` 的页面 `fetch`，可用性没有保证。
