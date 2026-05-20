# Tomato Focus

一个面向 macOS 的 Electron 番茄时钟。重点不是做一个简单倒计时，而是提供真正高频可用的桌面专注工具。

## 功能

- 专注、短休息、长休息三阶段番茄钟
- 可配置时长、长休间隔、自动进入下一阶段
- 任务队列、当前任务绑定、已完成任务清理
- 系统通知、提示音、醒目闪烁提醒
- 窗口置顶、紧凑模式、专注期间防止屏幕休眠
- 本地持久化设置、任务和统计数据
- macOS DMG 打包

## 开发

```bash
npm install
npm run dev
```

## 构建 macOS DMG

```bash
npm run dist:mac
```

构建产物在 `release/` 目录中。

## 说明

当前构建为未签名 DMG，适合本机安装和分发验证。如果要面向公开用户发布，需要接入 Apple Developer ID 签名和 notarization。
