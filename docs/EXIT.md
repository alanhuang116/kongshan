# 「归」退出按钮 · 真机验收清单

入口：微信小程序 web-view 内，右上「册」→ 竹简最底下的朱砂「归」。
普通浏览器 / 独立 H5 **没有**这一枚，也不会请求微信 JSSDK。

## 两个域的关系（先看清，别再退回安乐窝自己）

- 游戏部署在 **`https://anlewo.iwenxuai.com`**（`deploy/k8s/deployment.yaml.tmpl` 的 host，独立 TLS / ingress）。
- liuyao H5 在 **`https://liuyao.iwenxuai.com`**（线上 `zhiji…/api/public/mini-program/liuyao` 的 `url` 字段）。
- 两者**跨域**；liuyao 是该 web-view 的初始 src 域、在业务域名白名单里，所以 web-view 内跨域换页是允许的。
- 用 `location.origin + '/'` 会跳回**安乐窝自己的根**，用户会觉得「没退出来」——这是本版要修的根因。

## 实现口径

- 退出主路径由 H5 独占：`flushProgress()` →（已有 `wx.miniProgram` 就尽力 `postMessage()` 埋点）→ **`location.replace('https://liuyao.iwenxuai.com/?v=me')`**。
- `exitReturnUrl()`：常量 `LIUYAO_ME_URL` 为主；`document.referrer` 只作弱兜底——跨域默认只带 origin（strict-origin-when-cross-origin，`?v=me` 会被抹掉），所以按 host 认 `*.iwenxuai.com` 且以 `liuyao.` 开头，再补 `/?v=me`；其它 referrer 一律用常量。
- 不等 JSSDK、不走 `navigateBack`：跨域换页不需要小程序能力。
- `postMessage` 只作来源登记：web-view 销毁时才可能送达，可能送达也可能不送达；小程序端 `onMessage` 只校验登记、**不导航**。
- 协议：`action='anlewo:exit'`、`v=1`、`from='anlewo'`、`nonce` 8–64 位、`|Date.now()-ts|<60s`、`origin===webview.js 的 this.webOrigin`。两端常量在 `src/app/miniprogram.ts` 与 `lib/exit-protocol.js`，改一处要同步两处。
- 存档：`flushProgress()` = `keepSpot()` + `flushSave()`（清 300ms 防抖并同步 `persist()`）；`anlewo:v1` 的 21 字段不变。

## 决策记录

- **为什么不能用 `location.origin`**：游戏在 `anlewo.iwenxuai.com`，那是安乐窝自己的域；退出必须跨域到 `liuyao.iwenxuai.com`，所以用绝对地址常量。
- **为什么不用 `navigateBack`**：从 liuyao H5 进游戏是同一 web-view 内换页，页面栈只有一层；`navigateBack` 无处可退（早期 800ms 兜底还把人送去了书斋/古诗词伪装页）。
- **为什么不回书斋伪装页**：书斋是受限设备/审核用的伪装页，不是用户要的「我的」。
- **为什么 referrer 只作兜底**：跨域 referrer 默认只带 origin，`?v=me` 一定丢；且 H5 用 pushState 切页时 referrer 也不可靠。常量才是主路径。
- **`?v=me` 的会话前提**：该页由 liuyao 服务端 `currentUser()` 渲染（`liuyao/src/app/page.tsx:13`）；会话失效时会优雅降到 intro，不白屏。这是 liuyao 侧既有行为，不需要 H5 处理。

## 已知边界

- **受限设备/特定定位坐标**：guardPage 只在**小程序页面栈发生切换**时把人弹回书斋。本版退出是同一 web-view 内跨域换页、不换栈，与 guardPage 无关。
- **postMessage 的送达时机**：换页销毁 web-view 时，`bindmessage` 可能送达也可能不送达。它只影响来源登记/埋点，**不影响退出**。
- **业务域名**：`anlewo.iwenxuai.com` 与 `liuyao.iwenxuai.com` 都必须在业务域名白名单内；H5 `location.origin` 需与 `webview.js` 的 `this.webOrigin` 一致，否则小程序端会静默丢弃退出意图（退出导航本身不受影响）。

## 微信开发者工具

- [ ] 从 liuyao「我的」页打开游戏：`?auto=1` 下「册」里能看到朱砂「归」和上面那道细线。
- [ ] 点「归」：遮罩 +「欲归去？／此间进度已存，来日可再续游。」+「且住」「归去」；焦点在「且住」。
- [ ] 「且住」/ 点遮罩 / Esc：只关弹层，册页还在，游戏继续，localStorage 无异常。
- [ ] 点「归去」：先落盘（重进游戏从原处继续），再**跨域回到 `https://liuyao.iwenxuai.com/?v=me`「我的」**，不是安乐窝自己的根。
- [ ] JSSDK 被拦截/未注入时点「归去」：仍然跨域回 liuyao 我的，不是「暂时回不去」。
- [ ] 模拟 `bindmessage`：合法意图只打印一条登记日志；伪造 origin / 过期 ts / 未知 action 被忽略；不导航、不弹窗、不 throw。
- [ ] 原有 `binderror` 错误页与「返回书斋」按钮照常工作（这是小程序 webview 页自己的返回，不是「归」）。

## 真机 iOS / Android（微信）

- [ ] home / study / experience / companion 四类入口进入游戏，「归」均可见可用。
- [ ] 点「归去」**从任意入口都跨域回到 `liuyao.iwenxuai.com/?v=me`**，不落在安乐窝根、不落在书斋伪装页。
- [ ] 未登录/会话失效时落 `/?v=me`：liuyao 优雅降到 intro，不白屏（属 liuyao 既有行为）。
- [ ] 退出后重进：位置、时辰、行囊、起居注都在（`anlewo:v1` 21 字段完整）。
- [ ] iOS 若点「归去」无响应：先确认 `wx.miniProgram` 是否注入；必要时在 webview.js 的 `src` 后试 `#wechat_redirect`（本版默认不加）。
- [ ] 弱网/无网：本地存档已落盘，跨域换页不依赖游戏网络。

## 浏览器回归（独立 H5）

- [ ] Chrome / Safari 桌面与移动：菜单里没有「归」，Network 无 `res.wx.qq.com`，游戏、存档、册页照旧。
- [ ] `ui=0` 截图模式不受影响；摇杆本体居中、疾键在右上不受影响。

## 本版修复后・真机复验（发版后请按此走一遍）

1. 微信开发者工具打开小程序 → 从 liuyao「我的」页进游戏；进页面时 Network 里应立刻看到 `jweixin-1.6.0.js` 请求完成（**不是**点「归去」时才发）。
2. 点「册」→「归」：弹层从第一帧起就居中，「欲归去？」四个字与「且住」按钮完整不被裁切，没有"先偏左再跳回"的抖动。
3. 点「归去」：**跨域回到 `https://liuyao.iwenxuai.com/?v=me`**，不是 `anlewo.iwenxuai.com` 的根；存档重进不丢。
4. 从 home / study / experience / companion 四种入口分别试一遍：落点都应是 liuyao 我的页，不随入口变化。
5. 把 `res.wx.qq.com` 拦掉再点「归去」：仍应跨域回 liuyao 我的；不应出现「暂时回不去」。
6. 普通浏览器回归：菜单无「归」、Network 无 `res.wx.qq.com`，其余玩法与存档照旧。
7. iOS 若仍点「归去」无响应：再单独验证是否需要在 webview.js 的 `src` 后加 `#wechat_redirect`（本版未改 src）。

## 自动化

- H5：`npm run typecheck`、`npm test`、`KS_URL=http://localhost:3800/ node tests/play/exit.mjs`（含弹层 0/150/300/600ms 逐帧居中、跨域换页到 `https://liuyao.iwenxuai.com/?v=me`、无通道仍换页）。
- 小程序：`npm --prefix E:/yiwen/yiwen-liuyao-mp test`（`tests/exit-message.test.mjs`）。
