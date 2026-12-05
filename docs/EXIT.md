# 「归」退出按钮 · 真机验收清单

入口：微信小程序 web-view 内，右上「册」→ 竹简最底下的朱砂「归」。
普通浏览器 / 独立 H5 **没有**这一枚，也不会请求微信 JSSDK。

## 实现口径（改代码前先看）

- 游戏与 liuyao H5 **同域、同一个 web-view**：从「我的」页（`/?v=me`）进游戏是同一 web-view 内换页，小程序页面栈没有多一层。
- 退出主路径由 H5 独占：`flushProgress()` → 可选 `postMessage()` → `wx.miniProgram.navigateBack({delta:1})`；
  退不动（`fail`、600ms 没离开、或 JSSDK 拿不到）就 **`location.replace(exitReturnUrl())` 在同一 web-view 内换页回来源页**。
- `exitReturnUrl()`：优先采用**同源且路径为 `/` 的 `document.referrer`**（如 `/?v=me`、`/?v=journal`、`/`）；
  取不到就用「我的」页 `/?v=me`。游戏与 liuyao H5 同域，换页不需要 JSSDK、不需要小程序配合。
- `postMessage` 只作来源登记：它在小程序后退/销毁时才送达，可能送达也可能不送达；小程序端 `onMessage` 只校验登记、**不导航**。
- 协议：`action='anlewo:exit'`、`v=1`、`from='anlewo'`、`nonce` 8–64 位、`|Date.now()-ts|<60s`、`origin===webview.js 的 this.webOrigin`。两端常量在 `src/app/miniprogram.ts` 与 `lib/exit-protocol.js`，改一处要同步两处。
- 存档：`flushProgress()` = `keepSpot()` + `flushSave()`（清 300ms 防抖并同步 `persist()`）；`anlewo:v1` 的 21 字段不变。

## 决策记录：为什么不用 reLaunch 到小程序原生页

早期方案用 `navigateBack` + 800ms 后 `reLaunch('/pages/shu/index?stay=1')` 兜底。真机证明这是错的：
- 用户从 liuyao H5 的「我的」页（`/?v=me`）进游戏，是同一 web-view 内换页，页面栈只有一层；
- `navigateBack` 无处可退，800ms 兜底就 `reLaunch` 到了书斋/古诗词伪装页；
- 目标从来不是小程序原生页，而是 H5 地址 `/?v=me`；同域换页用 `location.replace` 即可。

## 已知边界（属设计行为，不在 H5 里绕）

- **受限设备/特定定位坐标**：guardPage 只在**小程序页面栈发生切换**时把人弹回书斋。本版退出是同一 web-view 内换页、不换栈，因此与 guardPage 无关。
- **postMessage 的送达时机**：`navigateBack`/换页销毁 web-view 时，`bindmessage` 可能送达也可能不送达。它只影响来源登记/埋点，**不影响退出**。
- **业务域名**：H5 域名必须在小程序后台业务域名白名单内；H5 `location.origin` 需与 `webview.js` 的 `this.webOrigin` 一致，否则小程序端会静默丢弃退出意图（退出导航本身不受影响）。

## 微信开发者工具

- [ ] 从任意入口打开 webview：`?auto=1` 下「册」里能看到朱砂「归」和上面那道细线。
- [ ] 点「归」：遮罩 +「欲归去？／此间进度已存，来日可再续游。」+「且住」「归去」；焦点在「且住」。
- [ ] 「且住」/ 点遮罩 / Esc：只关弹层，册页还在，游戏继续，localStorage 无异常。
- [ ] 点「归去」：先落盘（重进游戏从原处继续），再回到进入游戏的那一页 H5（通常 `/?v=me`「我的」；从 `/?v=journal` 进就回 journal）。
- [ ] JSSDK 被拦截/未注入时点「归去」：仍然换页回 `/?v=me`，控制台有 `[anlewo] 退出改走同域换页…`，不是「暂时回不去」。
- [ ] 模拟 `bindmessage`：合法意图只打印一条登记日志；伪造 origin / 过期 ts / 未知 action 被忽略；不导航、不弹窗、不 throw。
- [ ] 原有 `binderror` 错误页与「返回书斋」按钮照常工作（这是小程序 webview 页自己的返回，不是「归」）。

## 真机 iOS / Android（微信）

- [ ] home / study / experience / companion 四类入口进入游戏，「归」均可见可用。
- [ ] 点「归去」**回到进入体验的那一页 H5**：从「我的」进就回「我的」，从「象簿/书斋」进就回对应页；不再落到书斋/古诗词伪装页。
- [ ] 退出后重进：位置、时辰、行囊、起居注都在（`anlewo:v1` 21 字段完整）。
- [ ] iOS 若点「归去」无响应：先确认 `wx.miniProgram` 是否注入；必要时在 webview.js 的 `src` 后试 `#wechat_redirect`（本版默认不加）。
- [ ] 弱网/无网：本地存档已落盘，同域换页不依赖网络。

## 浏览器回归（独立 H5）

- [ ] Chrome / Safari 桌面与移动：菜单里没有「归」，Network 无 `res.wx.qq.com`，游戏、存档、册页照旧。
- [ ] `ui=0` 截图模式不受影响；摇杆本体居中、疾键在右上不受影响。

## 本版修复后・真机复验（发版后请按此走一遍）

1. 微信开发者工具打开小程序 → 从「我的」页进游戏；进页面时 Network 里应立刻看到 `jweixin-1.6.0.js` 请求完成（**不是**点「归去」时才发）。
2. 点「册」→「归」：弹层从第一帧起就居中，「欲归去？」四个字与「且住」按钮完整不被裁切，没有"先偏左再跳回"的抖动。
3. 点「归去」：**回到「我的」页 `/?v=me`**（同一 web-view 内换页），不该出现弹层关了但游戏还在跑；存档重进不丢。
4. 从「象簿 / 书斋」等其它 H5 页进游戏，再点「归去」：应回到那一页（`document.referrer` 同源根路径），而不是固定回「我的」。
5. 把 `res.wx.qq.com` 拦掉再点「归去」：仍应换页回来源页；控制台有 `[anlewo] 退出改走同域换页…` 说明原因；不再以「暂时回不去」为主结果。
6. 普通浏览器回归：菜单无「归」、Network 无 `res.wx.qq.com`，其余玩法与存档照旧。
7. iOS 若仍点「归去」无响应：再单独验证是否需要在 webview.js 的 `src` 后加 `#wechat_redirect`（本版未改 src）。

## 自动化

- H5：`npm run typecheck`、`npm test`、`KS_URL=http://localhost:3800/ node tests/play/exit.mjs`（含弹层 0/150/300/600ms 逐帧居中、navigateBack fail 后换页到 `/?v=me`、referrer 为 `/?v=journal` 时回 journal、JSSDK 被拦仍换页）。
- 小程序：`npm --prefix E:/yiwen/yiwen-liuyao-mp test`（`tests/exit-message.test.mjs`）。
