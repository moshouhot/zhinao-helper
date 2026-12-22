# 知鸟学习平台增强脚本 (ZhiNiao Helper)

适用于知鸟学习平台（`*.zhi-niao.com`）的油猴（Tampermonkey / Violentmonkey）用户脚本。

## 功能特性

- **失焦 / 切屏不暂停**：伪装 `document.hidden` / `visibilityState` / `hasFocus()` 并拦截页面级 `visibilitychange`、`blur`、`focusout` 监听，切换标签页、取消最大化或切到其他窗口时继续播放与记录进度。
- **拦截强制全屏防切屏弹窗**：在 `queryVasOperation2NativeList.do` 中移除 `OP_SCREEN_CAPTURE_CONTROL_APP` 策略标记，避免反复弹出最大化锁定提示。
- **移除页面与播放器水印**：剔除 `OP_SECURE_WATER_MARK_APP`、清空 `securewatermarkclient/query.do` 水印配置，并隐藏页面及全屏播放器叠加的 Canvas 水印层。
- **解锁进度条拖拽**：在 `queryCourseDetail.do`、`queryStoreCourseDetail.do`、`selectResourceRule.do` 响应中解锁 `canFF`，支持自由拖拽与点击跳转播放进度；对无内置控制栏的独立 `<video>`/`<audio>` 提供兜底控制条。
- **1X ～ 3X 倍速播放**：解锁 `isOpenDouble` 并接管播放器倍速菜单，提供 **`1X`、`1.5X`、`2X`、`3X`** 预设以及 **自定义倍速输入（1 ～ 3 倍）**，同一会话跨章节自动保持倍速。

## 安装方法

1. 在浏览器中安装 [Tampermonkey](https://www.tampermonkey.net/) 或 [Violentmonkey](https://violentmonkey.github.io/) 扩展。
2. 点击一键安装链接（或复制脚本内容新建脚本）：
   - [直接安装 `zhinao-no-blur-pause.user.js`](https://raw.githubusercontent.com/moshouhot/zhinao-helper/main/zhinao-no-blur-pause.user.js)
3. 安装后刷新知鸟课程页面即可生效。

## 免责声明

本项目仅供个人学习与前端技术研究使用，请遵守所在机构与平台的相关规定。

## License

[MIT](./LICENSE)
