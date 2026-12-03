# 防盗链只给图片元素设 no-referrer，不改文档级 Referrer Policy

图床会按 `Referer` 拒绝部分图片请求。JAVDB 是 Rails 应用，非 GET 请求要通过 CSRF 来源校验；文档级 `no-referrer` 会让表单提交不带 `Referer`、`Origin` 为 `null`，校验失败后服务端重置会话，登录验证码随之失效，用户陷入回到 `/login` 的循环。所以 `ensureImageNoReferrer` 只给 `img` 元素设 `referrerpolicy="no-referrer"`，跳过验证码图片，并删除页面里残留的 `no-referrer` meta。

## 备选方案

- **文档级 `<meta name="referrer" content="no-referrer">`**：登录、登出、清单、标记等所有非 GET 请求都过不了来源校验，脚本自己带 `X-CSRF-Token` 的标记写入也一样。

## 后果

- 属性要逐个元素加：启动时全量扫描一次，之后由 `observeMutations` 扫描每批新增节点的子树。
