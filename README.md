# Mark 视频下载器 · Mark Video Downloader

一款基于油猴（Tampermonkey / Greasemonkey）的多平台视频 / 音频下载脚本，页面内嵌半透明下载按钮，一键解析并保存可直接播放的 H.264 MP4，支持 MP3 音频提取。

> 作者：**标记**（GitHub：[981773252](https://github.com/981773252)）
> 如果这个脚本对你有用，欢迎 **Star ⭐ 收藏、关注作者、Issue 反馈**，后续会持续更新适配更多站点。

---

## ✨ 功能特性

- **多平台聚合**：一个脚本覆盖主流短视频、社交、音乐、直播站点，无需每个站点装一个插件。
- **优先 H.264 MP4**：解析时优先返回可直接播放的 H.264 + AAC MP4，避免下载到 VP9 / HEVC / AV1 后无法在普通播放器打开。
- **页面内嵌按钮**：视频上方显示半透明下载按钮，另附悬浮面板，可拖动摆放位置，不遮挡内容。
- **本站会话直连解析**：Instagram、抖音等平台直接使用页面自身的会话与接口解析 CDN 直链，不跳转到第三方解析网页。
- **音视频可选**：支持下载视频 MP4，也可提取音频 MP3。
- **免跳转落盘**：直连流在本地抓为 Blob 后通过 `download` 属性保存，不打开新标签页。

## 🎬 支持站点

| 类型 | 站点 |
| --- | --- |
| 短视频 / 视频 | YouTube、TikTok、抖音（Douyin）、B 站（Bilibili）、Twitch、Dailymotion、Rutube、OK.ru、Odysee、Streamable、Imgur、9GAG、Pinterest |
| 社交平台 | Instagram Reels、X（Twitter）、Facebook、Reddit、Bluesky |
| 音乐音频 | SoundCloud、Bandcamp、Mixcloud |

> 站点会随版本持续增加；如某站点解析失败，可在 Issue 里附上视频链接。

## 📦 安装

### 前置条件

- 浏览器安装用户脚本管理器：[Tampermonkey](https://www.tampermonkey.net/)（推荐）或 Greasemonkey。

### 方式一：直接安装（推荐）

点击仓库中的 `Mark-VideoDownloader.user.js`，在 Tampermonkey 安装页确认添加即可。

### 方式二：手动安装

1. 下载本仓库的 `Mark-VideoDownloader.user.js`。
2. 打开 Tampermonkey 面板 → **添加新脚本**。
3. 用下载的脚本内容覆盖编辑器里的默认模板，保存（`Ctrl / Cmd + S`）。
4. 刷新目标站点页面，按钮即出现。

## 🖱️ 使用说明

1. 打开任意支持站点的视频 / Reel / 短视频页面。
2. 视频上方或页面侧边会出现 **↓ Mark** 下载按钮 / 悬浮面板。
3. 点击后选择清晰度或音频格式，脚本解析完成后自动保存到浏览器下载目录。
4. 悬浮面板可拖动到任意位置；按钮可在 Tampermonkey 脚本菜单里开关。

## 🧰 附带工具：转码 H.264

仓库内的 `转码H264.command`（macOS）用于把少量 VP9 / HEVC / AV1 等无法直接播放的 MP4 转成 H.264 + AAC MP4：

- 把一个或多个 MP4 文件 / 文件夹拖到脚本上；不带参数则处理 `~/Downloads` 下全部 MP4。
- 依赖本机 `ffmpeg / ffprobe`（脚本会自动在 Topaz Video AI 目录或 PATH 中查找）。

## 📌 说明

- 脚本仅在本地浏览器内读取当前页面信息，解析结果用于个人保存。
- 部分站点需要保持页面登录状态才能取到完整画质；公开视频通常可直接下载。
- 下载内容的版权归原作者 / 平台所有，请遵守当地法律法规与平台条款。

## 👤 作者与支持

- GitHub：[981773252](https://github.com/981773252)
- 觉得好用请给个 **Star ⭐**，并 **关注** 获取后续更新；有问题或想加站点，欢迎提 Issue。

## 📄 许可证

本项目按 MIT 许可证发布，可自由使用与二次修改。
