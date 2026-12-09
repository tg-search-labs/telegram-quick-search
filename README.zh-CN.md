# telegram-quick-search

[English](README.md) | 简体中文

**telegram-quick-search** 让你在网页上划词或输入关键词后，一键跳转到 Telegram 搜索机器人。项目提供 **Chrome / Edge / Brave Manifest V3 扩展** 与 **Tampermonkey / Violentmonkey 油猴脚本** 两种形态。

默认对接 [@cqbot](https://t.me/cqbot)：面向频道检索、22 类内容分类浏览，并支持视频时长等筛选。本仓库只实现 **客户端 `kw_` 深链编码**，Bot 服务由运营方独立部署。

## `kw_` 协议说明

Telegram 的 `/start` 参数最长 **64 字符**。关键词编码方式为：

```text
/start kw_<base64url(UTF-8 关键词，最多 45 字节)>
```

与后端一致的规则：

1. 连续空白折叠为单个空格并 `trim`。
2. 关键词为空时，扩展使用 `gh_ext`，油猴脚本使用 `gh_userscript`。
3. 按 **Unicode 码点** 截断 UTF-8，避免汉字或 Emoji 被劈断。
4. Base64URL、无 `=` 填充，字符集为 `[A-Za-z0-9_-]`。

若编码后短于完整划词，可将完整选区（最多 64 码点）写入剪贴板，便于手动粘贴。

## 功能一览

| 形态 | 能力 |
|------|------|
| **浏览器扩展** | 右键菜单搜索、弹窗输入、划词悬浮 `🔍 TG` 胶囊、`Alt+S` |
| **油猴脚本** | 全站划词胶囊 + 菜单（搜索、开关胶囊、切换协议、设置 Bot） |
| **共享核心** | `src/shared/deeplink.mjs` 为唯一事实源，由 `npm run build` 同步 |

Bot 用户名可自定义（`^[A-Za-z][A-Za-z0-9_]{2,31}$`，非法则回退 `cqbot`）；可在 `t.me` 网页与 `tg://` 桌面协议之间切换。

## 安装

仓库已包含构建产物（`extension/icons/`、`extension/lib/` 与油猴脚本），**普通用户无需安装 Node.js**。

### 浏览器扩展

1. **下载**或克隆本仓库。
2. 打开 `chrome://extensions`（或 Edge / Brave 对应页面）。
3. 开启**开发者模式**。
4. **加载已解压的扩展程序**，选择仓库中的 `extension/` 目录。

### 油猴脚本（Tampermonkey / Violentmonkey）

可直接用 Raw 链接安装（多数管理器支持一键导入）：

[https://raw.githubusercontent.com/tg-search-labs/telegram-quick-search/main/userscript/telegram-quick-search.user.js](https://raw.githubusercontent.com/tg-search-labs/telegram-quick-search/main/userscript/telegram-quick-search.user.js)

也可从本地克隆中打开 `userscript/telegram-quick-search.user.js` 手动导入。

## 开发与测试

无第三方 npm 运行时依赖，需 Node.js 20+。

```bash
npm run build
npm test
```

## 目录结构

```text
src/shared/deeplink.mjs
scripts/build.mjs
extension/
userscript/
tests/deeplink.test.mjs
```

## 许可证

MIT — 见 [LICENSE](LICENSE)。