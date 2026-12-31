# hls.js 在首次播放 HLS 时从 jsDelivr 按固定版本下载执行，不做完整性校验

主源码不使用 `@require`（见 [ADR-0001](0001-single-file-no-build.md)），所以 `loadHlsClass` 在第一次需要播放 m3u8 时经 `GM_xmlhttpRequest` 下载 `HLS_CDN_URL`（jsDelivr 上固定版本的 hls.js），通过临时 `module` / `exports` 或隔离壳对象执行 UMD 工厂，并将导出类缓存在闭包变量 `cachedHlsClass` 中，既不读取也不写入页面 `window.Hls`。版本固定是为了让 hls.js 的事件、错误类型和 loader 接口与 `GMHlsLoader` 一致。下载内容不做完整性校验：jsDelivr 上的文件被篡改时，篡改后的代码会以脚本权限在 JAVDB 页面执行，这是已接受的风险。

## 备选方案

- **用 `@require` 预先加载**：脚本能否安装和启动会取决于外部地址是否可用。

## 后果

- jsDelivr 不可达只影响 HLS 线路，MP4 线路和 javspyl 线路不受影响。
