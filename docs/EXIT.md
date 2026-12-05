# 「归」退出按钮 · 真机验收清单

入口：微信小程序 web-view 内，右上「册」→ 竹简最底下的朱砂「归」。
普通浏览器 / 独立 H5 **没有**这一枚，也不会请求微信 JSSDK。

## 实现口径（改代码前先看）

- 退出主路径由 H5 独占：`flushProgress()` → 可选 `postMessage()` → `wx.miniProgram.reLaunch({ url: '/pages/me/index' })`。
  **不用 `navigateBack`、不做 800ms 兜底**：页面栈上一页可能是书斋/古诗词伪装页，只有清空页面栈直达「我的」才 100% 保证落点。
- `postMessage` 只作来源登记：它在小程序后退/销毁时才送达，**不能**承担退出动作；小程序端 `onMessage` 只校验登记、**不导航**。
- 协议：`action='anlewo:exit'`、`v=1`、`from='anlewo'`、`nonce` 8–64 位、`|Date.now()-ts|<60s`、`origin===webview.js 的 this.webOrigin`。两端常量在 `src/app/miniprogram.ts` 与 `lib/exit-protocol.js`，改一处要同步两处。
- 落点：H5 侧 `EXIT_TARGET_URL = '/pages/me/index'`（常量只此一处；`yiwen-liuyao-mp` 仓内不再有 H5 需要对齐的退出落点常量）。
- 存档：`flushProgress()` = `keepSpot()` + `flushSave()`（清 300ms 防抖并同步 `persist()`）；`anlewo:v1` 的 21 字段不变。

## 已知边界（属设计行为，不在 H5 里绕）

- **受限设备/特定定位坐标**：`yiwen-liuyao-mp/lib/device.js` 判为受限后，`lib/page-guard.js` 会把所有页面统一 `reLaunch('/pages/shu/index?stay=1')`。即使 H5 已经 `reLaunch` 到「我的」，guardPage 仍会把「我的」弹回书斋——那是伪装页的设计行为，**不是退出功能的 bug**。
- **postMessage 的送达时机**：`reLaunch` 销毁 web-view 时，`bindmessage` 可能送达也可能不送达（微信的实现细节）。它只影响来源登记/埋点，**不影响退出本身**。
- **业务域名**：H5 域名必须在小程序后台业务域名白名单内；H5 `location.origin` 需与 `webview.js` 的 `this.webOrigin` 一致，否则小程序端会静默丢弃退出意图（退出导航本身不受影响）。

## 微信开发者工具

- [ ] 从任意入口打开 webview：`?auto=1` 下「册」里能看到朱砂「归」和上面那道细线。
- [ ] 点「归」：遮罩 +「欲归去？／此间进度已存，来日可再续游。」+「且住」「归去」；焦点在「且住」。
- [ ] 「且住」/ 点遮罩 / Esc：只关弹层，册页还在，游戏继续，localStorage 无异常。
- [ ] 点「归去」：先落盘（重进游戏从原处继续），再 **`reLaunch` 直达 `/pages/me/index`「我的」**；不经过书斋、不依赖页面栈深度。
- [ ] 模拟 `bindmessage`：合法意图只打印一条登记日志；伪造 origin / 过期 ts / 未知 action 被忽略；不导航、不弹窗、不 throw。
- [ ] 原有 `binderror` 错误页与「返回书斋」按钮照常工作（这是小程序 webview 页自己的返回，不是「归」）。

## 真机 iOS / Android（微信）

- [ ] home / study / experience / companion 四类入口进入游戏，「归」均可见可用。
- [ ] 点「归去」**从任意入口都落在「我的」**（`pages/me/index`），不落在书斋、不落在来源页。
- [ ] 退出后重进：位置、时辰、行囊、起居注都在（`anlewo:v1` 21 字段完整）。
- [ ] iOS 若点「归去」无响应：先确认 `wx.miniProgram` 是否注入；必要时在 webview.js 的 `src` 后试 `#wechat_redirect`（本版默认不加）。
- [ ] 弱网/无网：本地存档已落盘，返回不依赖网络。
- [ ] 受限设备/特定坐标：确认「我的」被 guardPage 弹回书斋属预期（见上文「已知边界」）。

## 浏览器回归（独立 H5）

- [ ] Chrome / Safari 桌面与移动：菜单里没有「归」，Network 无 `res.wx.qq.com`，游戏、存档、册页照旧。
- [ ] `ui=0` 截图模式不受影响；摇杆本体居中、疾键在右上不受影响。

## 本版修复后・真机复验（发版后请按此走一遍）

> 修的三处：① 弹层卡片改用只做 Y 位移的 `rise`（原先 `rise-x` 带 `translate(-50%)`，动画期间把卡片左推半个身位）；
> ② JSSDK 改为进页面即预加载、失败/超时可重试，退出不再静默 return；
> ③ 退出落点改为 `reLaunch('/pages/me/index')`，替换 navigateBack + 书斋兜底。

1. 微信开发者工具打开小程序 → 书斋/四类入口进游戏，进页面时 Network 里应立刻看到 `jweixin-1.6.0.js` 请求完成（**不是**点「归去」时才发）。
2. 点「册」→「归」：弹层从第一帧起就居中，「欲归去？」四个字与「且住」按钮完整不被裁切，没有"先偏左再跳回"的抖动。
3. 点「归去」：**立刻落到「我的」**（`pages/me/index`），不该出现弹层关了但游戏还在跑；从 home / study / experience / companion 四种入口分别试一遍，落点应一致。存档重进不丢。
4. 受限设备/特定坐标再试一次：若「我的」被 guardPage 弹回书斋，属伪装页设计（见「已知边界」），不算失败；请确认这是设备/坐标策略导致，而不是退出链路。
5. 弱网/断网把 `res.wx.qq.com` 拦掉再点「归去」：游戏底部应浮出「暂时回不去，请点小程序右上角关闭」，控制台有 `[anlewo] 退出未执行：wx.miniProgram 通道不可用`；再点一次「归去」应重新尝试加载而不是毫无反应。
6. 普通浏览器回归：菜单无「归」、Network 无 `res.wx.qq.com`，其余玩法与存档照旧。
7. iOS 若仍点「归去」无响应：再单独验证是否需要在 webview.js 的 `src` 后加 `#wechat_redirect`（本版未改 src）。

## 自动化

- H5：`npm run typecheck`、`npm test`、`KS_URL=http://localhost:3800/ node tests/play/exit.mjs`（含弹层 0/150/300/600ms 逐帧居中、reLaunch 落「我的」、通道失败兜底）。
- 小程序：`npm --prefix E:/yiwen/yiwen-liuyao-mp test`（`tests/exit-message.test.mjs`）。
