# 收藏库只存图片路径，渲染时拼接当前图床域名

JAVDB 的图床域名会随 CDN 调整而更换，而作品记录要长期保存，还会随备份在设备之间迁移。所以 `movies` 中的 `coverThumb`、`coverLarge`、`actors[].avatar` 与 `customMeta.actors.added[].avatar` 只存去掉协议、域名与 `/rhe951l4q` 前缀、且将 `/small_covers/` 规范为 `/thumbs/` 后的相对路径。`FAV.stripHost` 在写入时过滤掉 `blob:`、`data:`、`javascript:` 等非 `http(s)` 伪协议；渲染时 `FAV.resolveImg`、`Top250ViewManager.updateImgServer` 与顶层纯函数 `normalizeFallbackImgUrl` 采用同一规范化契约，为路径补上有效图床域名；库中历史遗留的完整地址、`/rhe951l4q` 或 `/small_covers/` 记录则在探测到图床域名后由 `FAV.ensureImgHost` 经 `normalizeMovieImgPaths` / `normalizeGalleryImgPaths` 统一治愈并写回。

## 备选方案

- **存完整地址**：图床换域名后库里的封面全部失效，只能重新抓取。
- **换图床时批量替换库内域名**：依赖存储时的域名格式，每次换图床都要改全库，旧备份导入后还要再改一遍。

## 后果

- `FAV.stripHost` 仅对已知 JAVDB 图床/站点域名或符合站内图床路径特征（`/rhe951l4q`、`/covers/`、`/thumbs/`、`/small_covers/`、`/avatars/`、`/samples/`）的地址剥离域名并转为相对路径，其它合法的第三方外部 `http(s)` 地址（如外部演员头像链接）原样保留，由 `FAV.resolveImg` 直接渲染；`TOP250` 回写已收藏记录时通过剥离域名的浅拷贝写回 `movies`，不污染 `javdb_top250_cache` 中的完整地址。
- `importJSON` 在计算 `fieldRichness` 前先对导入的 `movies` 和 `gallery` 做路径规范化，导出时省略 `lastImgHost` 并在导入后删除本地 `lastImgHost`，确保跨设备导入后重新触发一次 `ensureImgHost` 校准。
