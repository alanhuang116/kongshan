# 「归」退出按钮 · 真机验收清单

入口：微信小程序 web-view 内，右上「册」→ 竹简最底下的朱砂「归」。
普通浏览器 / 独立 H5 **没有**这一枚，也不会请求微信 JSSDK。

## 实现口径（改代码前先看）

- 退出主路径由 H5 独占：`flushProgress()` → 可选 `postMessage()` → `wx.miniProgram.navigateBack({delta:1, fail: reLaunch('/pages/shu/index?stay=1')})`。
- `postMessage` 只在小程序后退/销毁时送达；小程序端 `onMessage` 只校验登记，**不导航**，否则会二次后退把书斋页弹掉。
- 协议：`action='anlewo:exit'`、`v=1`、`from='anlewo'`、`nonce` 8–64 位、`|Date.now()-ts|<60s`、`origin===webview.js 的 this.webOrigin`。两端常量在 `src/app/miniprogram.ts` 与 `lib/exit-protocol.js`，改一处要同步两处。
- 落点 URL `/pages/shu/index?stay=1` 同时见 H5 `EXIT_FALLBACK_URL` 与小程序 `lib/route.js`，改一处要同步两处。
- 存档：`flushProgress()` = `keepSpot()` + `flushSave()`（清 300ms 防抖并同步 `persist()`）；`anlewo:v1` 的 21 字段不变。

## 微信开发者工具

- [ ] 从书斋 `navigateTo` 打开 webview：`?auto=1` 下「册」里能看到朱砂「归」和上面那道细线。
- [ ] 点「归」：遮罩 +「欲归去？／此间进度已存，来日可再续游。」+「且住」「归去」；焦点在「且住」。
- [ ] 「且住」/ 点遮罩 / Esc：只关弹层，册页还在，游戏继续，localStorage 无异常。
- [ ] 点「归去」：先落盘（重进游戏从原处继续），再退回来源页； Network 里没有多余请求（若容器未注入 wx，只会在这一刻按需加载 jweixin-1.6.0.js）。
- [ ] 模拟 `bindmessage`：合法意图只打印一条登记日志；伪造 origin / 过期 ts / 未知 action 被忽略；不导航、不弹窗、不 throw。
- [ ] 原有 `binderror` 错误页与「返回书斋」按钮照常工作。

## 真机 iOS / Android（微信）

- [ ] home / study / experience / companion 四类入口进入游戏，「归」均可见可用。
- [ ] 点「归去」退回书斋或来源页；只退一层，不越过书斋。
- [ ] 页面栈只有一层（`home` 走 `redirectTo`）：`navigateBack` 失败后 `reLaunch` 兜底落到书斋。
- [ ] 退出后重进：位置、时辰、行囊、起居注都在（`anlewo:v1` 21 字段完整）。
- [ ] iOS 若点「归去」无响应：先确认 `wx.miniProgram` 是否注入；必要时在 webview.js 的 `src` 后试 `#wechat_redirect`（本版默认不加）。
- [ ] 弱网/无网：本地存档已落盘，返回不依赖网络。
- [ ] 业务域名已配置；H5 域名与 `this.webOrigin` 完全一致（否则意图会被 origin 校验丢弃）。

## 浏览器回归（独立 H5）

- [ ] Chrome / Safari 桌面与移动：菜单里没有「归」，Network 无 `res.wx.qq.com`，游戏、存档、册页照旧。
- [ ] `ui=0` 截图模式不受影响；摇杆本体居中、疾键在右上不受影响。

## 自动化

- H5：`npm run typecheck`、`npm test`、`KS_URL=http://localhost:3800/ node tests/play/exit.mjs`。
- 小程序：`npm --prefix E:/yiwen/yiwen-liuyao-mp test`（`tests/exit-message.test.mjs`）。
