# 安乐窝 H5「归」退出按钮 —— 技术实现方案

> 架构师：高见远（Gao） ｜ 输入：产品经理许清楚的交互原型 + 主理人实地探明的代码事实
> 适用仓库：`E:/yiwen/kongshan`（H5 游戏）、`E:/yiwen/yiwen-liuyao-mp`（原生微信小程序）
> 本文是**设计文档，不含实现代码改动**；所有路径为绝对路径，事实与推断已分开标注。

---

## 0. 方案总览一句话 + 整体架构图

**一句话**：在 H5 右上「册」竹简菜单底部加一枚仅微信小程序内可见的「归」条目 → 二次确认 → H5 先同步 flush 存档，再尽力 `postMessage` 埋点，最后 `location.replace('https://liuyao.iwenxuai.com/?v=me')` 在同一个 web-view 内跨域换页回 liuyao「我的」页；`postMessage`/`bindmessage` 仅作可选的来源登记与埋点，**不承担退出动作本身**。

### 0.1 整体架构链路图（含每一环所在文件）

```mermaid
flowchart TD
    subgraph H5["H5 游戏 · E:/yiwen/kongshan"]
        A["src/app/Hud.tsx<br/>Menu() 渲染「归」slip；点按弹出确认"]
        B["src/app/ExitConfirm.tsx<br/>墨色遮罩 + 居中竹简卡片<br/>且住 / 归去"]
        C["src/app/miniprogram.ts（新建）<br/>isInMiniProgram() 环境判断<br/>ensureJSSDK() 按需加载<br/>exitToMiniProgram() 退出编排"]
        D["src/app/store.ts + src/app/ks.ts<br/>flushSave() + keepSpot()<br/>→ anlewo:v1 落盘"]
        E["src/types/env.d.ts<br/>Window.wx 类型声明"]
        F["src/app/styles/extra/exit.css<br/>归条目 / 弹层样式（自动 import）"]
    end

    subgraph BRIDGE["微信 web-view 通道"]
        G["window.wx.miniProgram<br/>（容器注入 或 按需加载 jweixin-1.6.0.js）"]
        H["wx.miniProgram.postMessage<br/>仅暂存，不立即送达"]
        I["location.replace('https://liuyao.iwenxuai.com/?v=me')<br/>跨域换页回 liuyao「我的」"]
    end

    subgraph MP["小程序 · E:/yiwen/yiwen-liuyao-mp"]
        J["pages/webview/webview.wxml<br/>web-view 新增 bindmessage=onMessage"]
        K["pages/webview/webview.js<br/>onMessage(e) 校验协议 + 埋点<br/>（不再次导航）"]
        L["lib/exit-protocol.js（新建）<br/>isValidExitIntent 白名单校验"]
        M["lib/route.js · returnToStudy()<br/>仅 webview 页「返回书斋」按钮使用"]
        N["liuyao「我的」<br/>https://liuyao.iwenxuai.com/?v=me"]
        O["pages/shu/index?stay=1<br/>书斋（受限设备伪装页）"]
    end

    A -->|点「归」| B
    B -->|点「归去」| C
    C -->|① 同步落盘| D
    C -->|② 可选登记| H
    C -->|③ 真正退出| I
    H -. "后退/销毁时批量送达" .-> J
    I -->|销毁 webview| J
    J --> K
    K --> L
    I -->|换页| N
    M -. "「返回书斋」按钮仍走这里" .-> O
    E -.类型支持.-> C
    F -.样式.-> A
    F -.样式.-> B
```

### 0.2 关键代码事实（已实地核对）

| 事实 | 位置 | 对方案的影响 |
| --- | --- | --- |
| `<web-view>` 当前只有 `binderror`，**无 `bindmessage`** | `webview.wxml:2` | 需新增 `bindmessage="onMessage"` |
| `webview.js` 已隐藏首页按钮：`wx.hideHomeButton()` | `webview.js:17` | 用户痛点来源；「归」是替代返回入口 |
| `returnToStudy()` = navigateBack 优先，否则 `reLaunch('/pages/shu/index?stay=1')` | `lib/route.js:54-59` | 仅 webview 页自己的「返回书斋」按钮使用；『归』改为跨域 `location.replace('https://liuyao.iwenxuai.com/?v=me')` 回 liuyao「我的」，不换小程序页面栈 |
| 存档键 `anlewo:v1`，21 字段由 `Saved` 定义 | `store.ts:70, 79-82` | 不增不减字段；只加 flush 能力 |
| 写盘是 300ms 防抖 `setTimeout` | `store.ts:232-236` | 需在退出前显式 flush，才能让「进度已存」成立 |
| `keepSpot()` 已在 `visibilitychange:hidden` / `pagehide` 挂接 | `ks.ts:196-197` | 退出时再主动调一次并 flush 更稳 |
| `KEEP_CLEAR` 已含 `.menu` | `Hud.tsx:23` | 「归」在 `.menu` 内，**无需改 KEEP_CLEAR** |
| `.sheet` 是右/底部抽屉，绑定 `ui.sheet` 状态 | `sheets.css:6,244`；`Sheet.tsx:9-30` | 不适合做居中确认；新建独立组件 |
| `styles/extra/*.css` 被自动 glob 引入 | `App.tsx:27` | 新增 `exit.css` 无需改 `App.tsx` |
| 全仓无微信 JSSDK 通道 / 无环境判断 | grep 结果 | 通道模块为全新能力 |
| `main.tsx` 同步入口 + 五连击面板挂载行 | `main.tsx:11,14` | **禁止改动**；本方案零触碰 |

---

## 1. 关键技术决策（结论 + 理由 + 备选对比）

### 1.1 通信方式：跨域换页回 liuyao「我的」，`postMessage` 仅辅助

**权威依据（事实）**：微信官方 web-view 文档明确写：
> `wx.miniProgram.postMessage`：向小程序发送消息，会在以下特定时机触发组件的 message 事件：**小程序后退、组件销毁、分享、复制链接（2.31.1）**。`e.detail = { data }`，data 是多次 postMessage 参数组成的数组。

社区实践补充（事实）：postMessage **自身不能触发** `bindmessage`；必须再调用 `navigateTo/navigateBack/switchTab/reLaunch/redirectTo` 之一，回调才会被触发。

**关键事实（真机实测 + 代码链）**：
- 游戏部署在 **`https://anlewo.iwenxuai.com`**（`deploy/k8s/deployment.yaml.tmpl:98` 的 host，独立 TLS / ingress）；liuyao H5 在 **`https://liuyao.iwenxuai.com`** —— **两个域**。
- 用户要落的是 liuyao H5 的「我的」页：`https://liuyao.iwenxuai.com/?v=me`。
- `location.origin` 是 `anlewo.iwenxuai.com`，拿它拼 `/` 只会回到安乐窝自己的根，等于没退出。
- liuyao 本来就是该 web-view 的初始 src 域、在业务域名白名单里，web-view 内跨域换页是允许的。

**结论（明确推荐）**：

| 角色 | 方式 | 理由 |
| --- | --- | --- |
| **退出动作（主路径）** | H5 直接 `location.replace('https://liuyao.iwenxuai.com/?v=me')` | 跨域绝对地址；不需要 JSSDK、不需要 `navigateBack` |
| **辅助通道（可选）** | 已经拿到 `wx.miniProgram` 就 `postMessage({data: exitIntent})` | 供小程序端登记来源/埋点；拿不到不加载、不等待、不挡换页 |
| **小程序 `onMessage`** | 校验协议后**只登记、不导航** | 退出已由 H5 完成；`onMessage` 再导航会改变落点或造成二次跳转 |

**决策记录：为什么不能用 `location.origin` / 不用 `navigateBack` / 不回书斋**：
- `location.origin` 是 `anlewo.iwenxuai.com`，会回到安乐窝自己的根；必须用 liuyao 的绝对地址。
- 早期方案 `navigateBack` + 800ms 后按 `document.visibilityState` 判断失败，`reLaunch('/pages/shu/index?stay=1')` 兜底，真机上落到了书斋/古诗词伪装页。
- 从 liuyao 进游戏是同一 web-view 内换页，页面栈只有一层，`navigateBack` 无处可退。
- referrer 只作弱兜底：跨域默认只带 origin（strict-origin-when-cross-origin，`?v=me` 会被抹掉）；按 host 认 liuyao 后自己补 `/?v=me`。
- `postMessage` 无法主动送达，只能做登记，不能承担退出。

**备选对比**：

| 方案 | 描述 | 评价 |
| --- | --- | --- |
| A（采用） | H5 `location.replace('https://liuyao.iwenxuai.com/?v=me')`；有通道才 postMessage 埋点 | ✅ 跨域回到 liuyao「我的」；不需要小程序能力 |
| B | H5 `location.origin + '/'` | ❌ 回到安乐窝自己的根，用户觉得「没退出来」 |
| C | H5 `navigateBack` + `fail→reLaunch('/pages/shu/index?stay=1')` | ❌ 真机已证实落到书斋/古诗词伪装页；`visibilityState` 判据误判 |
| D | H5 `reLaunch` 到某个小程序原生页 | ❌ 目标不是原生页；页面栈/guardPage 都会掺进来 |
| E | H5 只 postMessage，靠 `onMessage` 导航 | ❌ 不可行：postMessage 不触发 bindmessage，需先导航，导致双重后退 |

### 1.2 JSSDK 引入方式：优先零请求探测，必要时按需动态加载

**待真机验证（事实未完全确定）**：`wx.miniProgram` 是否由小程序 web-view 容器**自动注入**。官方文档说"web-view 网页中可使用 JSSDK 1.3.2 提供的接口"，社区多数实践说需要引入 `jweixin-1.6.0.js` 才会把 `miniProgram` 挂到 `wx` 上；也有反馈称容器已注入。两种都要能工作。

**结论（推荐写法，兼顾零网络请求红线）**：

```ts
// 语义伪码，详见 3.2
function getWx() { return (window as any).wx?.miniProgram ?? null; }   // ① 优先复用注入对象：零网络请求

async function ensureBridge() {
  if (getWx()) return true;                                             // ② 已注入，直接用
  if (!isInMiniProgram()) return false;                                 // ③ 普通浏览器：绝不加载
  await loadScript('https://res.wx.qq.com/open/js/jweixin-1.6.0.js');   // ④ 仅小程序内、点击退出时才加载
  return !!getWx();
}
```

- **不在模块顶层加载 JSSDK**：独立 H5 / 普通浏览器下按钮不显示，也**不会发出任何新网络请求**，守住"默认零请求"红线。
- **不用 npm 包**：`@types/weixin-js-sdk` 之类无必要；用 `src/types/env.d.ts` 手写最小 `Window.wx` 声明即可，避免构建体积与不必要依赖。
- **iOS 无响应兜底**：官方文档 Bug&Tip 提到 iOS 上 JSSDK 调用无响应时可在 `src` 后加 `#wechat_redirect`。本方案默认不改 `src`（避免影响现有登录/支付链路），列为真机验证项，若复现再在小程序侧 `webview.js` 的 `src` 拼接处定点处理。

### 1.3 小程序接收入口：`bindmessage` + 白名单校验 + 不导航

**结论**：
- `webview.wxml`：`<web-view ... binderror="failed" bindmessage="onMessage" />`（只加一个属性，不动 `devicePageAllowed`/`wx:if="{{src}}"` 结构）。
- `webview.js`：新增 `onMessage(e)`，`e.detail.data` 是数组，逐条校验；合法的退出意图只登记（如 `console.info`/埋点），**不调用 `returnToStudy()`**。
- 校验模块抽到 `lib/exit-protocol.js`，便于单测。

**协议格式**（`ExitIntent`）：
```json
{ "action": "anlewo:exit", "v": 1, "nonce": "<ts>-<random>", "ts": 1730000000000, "from": "anlewo", "origin": "https://<业务域名>" }
```

**安全校验要点（逐条）**：
1. `action === 'anlewo:exit'` 且 `v === 1` —— 协议白名单，忽略未知消息（页面上其他 postMessage 不受影响）。
2. `from === 'anlewo'` —— 来源标识白名单。
3. `typeof nonce === 'string'` 且长度 8–64 —— 防伪造/格式校验。
4. `typeof ts === 'number'` 且 `Math.abs(Date.now() - ts) < 60_000` —— 防重放（web-view 生命周期内多条消息批量送达）。
5. `origin === this.webOrigin` —— **关键**：`webview.js:32/46` 已保存 `this.webOrigin`（当前 web-view 的源）。只有当前业务域名的页面发的意图才算数，防止第三方 iframe 或外部页伪造。
6. 全程**不执行导航**，只记录；即使校验失败也静默忽略，绝不 throw、绝不弹窗（避免打断用户）。

### 1.4 环境判断：UA 同步判定为主，`__wxjs_environment` / `getEnv` 为辅

**结论（推荐函数）**：
```ts
export function isInMiniProgram(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  // 微信 7.0.0+ 的 web-view UA 含 "miniProgram"；同时要求 MicroMessenger 以防 UA 伪装
  return /miniProgram/i.test(ua) && /MicroMessenger/i.test(ua)
      || (window as any).__wxjs_environment === 'miniprogram';
}
```

- **为什么用 UA 作主判据**：按钮显隐要在 render 时同步决定；`__wxjs_environment` 要等 `WeixinJSBridgeReady`，时机晚，单独用作主判据会导致首帧闪现。
- **容错**：普通浏览器 / 独立 H5 / 非微信 webview 全部返回 false → 「归」条目不渲染，体验零变化。
- **辅助确认（可选，异步）**：`wx.miniProgram.getEnv(res => res.miniprogram)` 可用于埋点确认，但不参与显隐（避免异步导致按钮闪现）。
- **待真机验证**：微信开发者工具 web-view 的 UA 是否含 `miniProgram`；若否，开发者工具里可临时用 `__wxjs_environment` 或注入调试开关验证，真机为准。

### 1.5 确认弹层：新建独立组件，不复用 `Sheet`

**结论**：新建 `src/app/ExitConfirm.tsx` + `src/app/styles/extra/exit.css`。

| 评估项 | 复用 `Sheet.tsx` | 新建 `ExitConfirm` |
| --- | --- | --- |
| 形态 | 右侧/底部抽屉（`sheets.css:6,244`） | 居中竹简卡片，符合原型 ✅ |
| 状态耦合 | 绑 `ui.sheet`、`openSheet(null)`、触发 `.hud.has-sheet` 隐藏 corner | 用 Hud 局部 state，不污染存档/UI 状态 ✅ |
| 按钮范式 | 「收」单按钮 | 「且住」「归去」双按钮，主按钮朱砂底 ✅ |
| 结论 | ❌ 不合适 | ✅ 推荐 |

- **挂载位置**：作为 `.hud` 的**最后一个子元素**内联渲染（`position: fixed; inset: 0; z-index: 100`）。`.hud > * { pointer-events: auto }` 已保证可点击（`hud.css:4`）。不走 portal，避免脱离 `.ks` 层叠上下文。
- **可点区**：「且住」「归去」`min-height/min-width: 44px`；遮罩整块可点关闭（等价"且住"）。
- **无 toast**：退出成功即离开页面；"进度已存"由弹层正文告知，不加额外 toast。
- **KEEP_CLEAR**：「归」在 `.menu` 内，`.menu` 已在 `KEEP_CLEAR`（`Hud.tsx:23`），**无需改动**；弹层出现时菜单保持打开（被遮罩覆盖），标记仍被 `.menu` 抑制。

---

## 2. 涉及文件清单

### 2.1 H5 游戏侧 `E:/yiwen/kongshan`

| 路径 | 改动类型 | 改动要点 |
| --- | --- | --- |
| `src/app/miniprogram.ts` | **新增** | 封装 `isInMiniProgram()` / `getWx()` / `ensureJSSDK()` / `exitToMiniProgram()`；定义 `ExitIntent`、`WxMiniProgram` 类型；构造 nonce/ts/origin |
| `src/app/Hud.tsx` | 修改 | ① `Menu()` 在两卷竹简之后加朱砂分隔线 + 「归」slip（`isInMiniProgram()` 为 true 才渲染，`data-testid="key-exit"`）；② 新增局部 state `exitConfirm` 与「归」点击处理；③ 在 `.hud` 末尾挂载 `<ExitConfirm>`；④ 「归去」调用 `exitToMiniProgram()` 后关闭弹层 |
| `src/app/ExitConfirm.tsx` | **新增** | 独立确认组件：`{open, onCancel, onConfirm}`；半透明墨色遮罩 + 居中竹简卡片；标题「欲归去？」正文「此间进度已存，来日可再续游。」；次按钮「且住」、主按钮「归去」（朱砂底）；Esc 键关闭；焦点初始落在「且住」防误触 |
| `src/app/styles/extra/exit.css` | **新增** | `.slip-exit`（朱砂细分隔线 + 朱砂字）、`.exit-mask`、`.exit-card`、`.exit-btn`、`.exit-btn-main`；复用 `--zhu`/`--ink`/`--glass-2`/`--tex`/`--kai`/`--brush` 变量；≥44px 点区；由 `App.tsx:27` 的 glob 自动引入，**无需改 App.tsx** |
| `src/app/store.ts` | 修改 | 新增导出 `flushSave()`：清 `pending` 定时器并同步调用 `persist()`；**不改** `KEY`、`Saved` 21 字段、`load()`、`patch()` 行为 |
| `src/app/ks.ts` | 修改 | 新增导出 `flushProgress()`：`keepSpot()` + `flushSave()`，供退出前调用；不改 `keepSpot()` 逻辑 |
| `src/types/env.d.ts` | 修改 | 追加 `interface Window { wx?: { miniProgram?: WxMiniProgram }; __wxjs_environment?: string }` 与 `WxMiniProgram` 最小接口声明（不影响现有 `ImportMetaEnv`） |

### 2.2 小程序侧 `E:/yiwen/yiwen-liuyao-mp`

| 路径 | 改动类型 | 改动要点 |
| --- | --- | --- |
| `pages/webview/webview.wxml` | 修改 | 第 2 行 `<web-view>` 增加 `bindmessage="onMessage"`；其余结构不动 |
| `pages/webview/webview.js` | 修改 | 新增 `onMessage(e)`：取 `e.detail.data` 数组，逐条调用 `isValidExitIntent(msg, this.webOrigin)`，合法则登记埋点；**不导航、不弹窗、不 throw**；保留现有 `back: returnToStudy` |
| `lib/exit-protocol.js` | **新增** | 导出 `isValidExitIntent(msg, expectedOrigin)` 与协议常量；纯函数，便于单测；校验 action/v/from/nonce/ts/origin |

### 2.3 明确**不改动**的文件（红线）

| 路径 | 原因 |
| --- | --- |
| `src/main.tsx` | 同步入口 `VITE_ANLEWO_SYNC`（第 11 行）与五连击调试面板（第 14 行）禁止触碰 |
| `src/app/App.tsx` | `styles/extra/*.css` 自动 glob，新增样式无需改此文件 |
| `src/app/store.ts` 的 `KEY`/`Saved`/21 字段 | 只加 flush 导出，字段结构零变化 |
| `lib/route.js` | `returnToStudy()` 已满足语义，复用即可；仅新增协议模块，不改路由逻辑 |
| `package.json` | 无新增 npm 依赖，保持默认零网络请求与构建体积 |

---

## 3. 数据结构与接口

### 3.1 类图（数据模型 + 服务）

```mermaid
classDiagram
    class Hud {
        +boolean menu
        +boolean exitConfirm
        +Menu() JSX
        +handleExitClick() void
        +handleConfirm() void
    }
    class ExitConfirm {
        +boolean open
        +onCancel() void
        +onConfirm() void
        +render() JSX
    }
    class MiniProgramBridge {
        +isInMiniProgram() boolean
        +getWx() WxMiniProgram|null
        +ensureJSSDK() Promise~boolean~
        +exitToMiniProgram() Promise~void~
    }
    class WxMiniProgram {
        +postMessage(opts) void
    }
    class ExitIntent {
        +string action
        +number v
        +string nonce
        +number ts
        +string from
        +string origin
    }
    class StorePersistence {
        +flushSave() void
        +persist() void
        +patch(partial) void
    }
    class KsRuntime {
        +flushProgress() void
        +keepSpot() void
    }
    class WebviewPage {
        +string src
        +string webOrigin
        +onMessage(e) void
        +onShow() void
        +back() void
    }
    class ExitProtocol {
        +isValidExitIntent(msg, expectedOrigin) boolean
        +ACTION string
        +VERSION number
        +MAX_AGE_MS number
    }
    class RouteLib {
        +returnToStudy() void
    }

    Hud --> ExitConfirm : 挂载 / open
    Hud --> MiniProgramBridge : 点「归去」调用 exitToMiniProgram
    ExitConfirm --> MiniProgramBridge : onConfirm 触发退出
    MiniProgramBridge --> WxMiniProgram : 探测 + 调用
    MiniProgramBridge ..> ExitIntent : 构造并 postMessage
    MiniProgramBridge --> KsRuntime : flushProgress
    KsRuntime --> StorePersistence : flushSave
    WxMiniProgram ..> WebviewPage : postMessage 登记；location.replace('https://liuyao.iwenxuai.com/?v=me') 销毁 web-view
    WxMiniProgram ..> WebviewPage : postMessage 经 bindmessage 送达
    WebviewPage --> ExitProtocol : 校验 e.detail.data[]
    WebviewPage ..> RouteLib : back 按钮复用 returnToStudy
```

### 3.2 通道协议 TypeScript 类型定义（`src/app/miniprogram.ts`）

```ts
export interface ExitIntent {
  action: 'anlewo:exit';   // 协议白名单
  v: 1;                    // 协议版本
  nonce: string;           // `${Date.now()}-${random}`，长度 8–64
  ts: number;              // Date.now()，小程序端容忍 ±60s
  from: 'anlewo';          // 来源白名单
  origin: string;          // location.origin，小程序端与 this.webOrigin 比对
}

export interface WxMiniProgram {
  postMessage(opts: { data: ExitIntent }): void;
}

// 跨域换页回 liuyao「我的」；不依赖小程序原生页
export const LIUYAO_ME_URL = 'https://liuyao.iwenxuai.com/?v=me';
export function exitReturnUrl(): string;
```

### 3.3 环境判断函数签名

```ts
export function isInMiniProgram(): boolean;                    // 同步，render 时决定显隐
export function getWx(): WxMiniProgram | null;                 // 优先复用注入对象
export async function ensureJSSDK(): Promise<boolean>;         // 按需加载，浏览器恒 false
export async function exitToMiniProgram(): Promise<void>;      // flush → 有通道才 postMessage → location.replace('https://liuyao.iwenxuai.com/?v=me')
```

### 3.4 确认弹层 Props

```ts
export interface ExitConfirmProps {
  open: boolean;
  onCancel: () => void;   // 「且住」/ 点遮罩 / Esc
  onConfirm: () => void;  // 「归去」
}
```

### 3.5 小程序端协议校验签名（`lib/exit-protocol.js`）

```js
/**
 * @param {unknown} msg 单条 postMessage 数据
 * @param {string} expectedOrigin webview.js 的 this.webOrigin
 * @returns {boolean}
 */
function isValidExitIntent(msg, expectedOrigin) { /* 见 1.3 六条校验 */ }
module.exports = { isValidExitIntent, ACTION: 'anlewo:exit', VERSION: 1, MAX_AGE_MS: 60000 };
```

---

## 4. 程序调用流程（时序图）

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant H as Hud.tsx
    participant C as ExitConfirm.tsx
    participant M as miniprogram.ts
    participant S as store.ts / ks.ts
    participant W as wx.miniProgram (JSSDK/注入)
    participant V as webview.wxml/js (小程序)

    rect rgb(238,238,238)
    Note over H,V: 分支一：普通浏览器 / 独立 H5（非微信环境）
    U->>H: 进入游戏
    H->>M: isInMiniProgram()
    M-->>H: false
    H-->>U: 菜单不渲染「归」条目，体验完全不变
    end

    U->>H: 点「册」
    H-->>U: 展开两卷竹简 + 朱砂分隔线 +「归」（仅小程序内）
    U->>H: 点「归」
    H->>C: setExitConfirm(true)
    C-->>U: 墨色遮罩 + 居中竹简卡片「欲归去？」

    alt 分支二：点「且住」/ 点遮罩 / Esc
        U->>C: 取消
        C->>H: onCancel → setExitConfirm(false)
        H-->>U: 留在游戏，无任何副作用
    else 分支三：点「归去」（主路径）
        U->>C: 确认
        C->>H: onConfirm
        H->>C: setExitConfirm(false)
        H->>M: exitToMiniProgram()
        M->>S: flushProgress() → keepSpot() + flushSave()
        S-->>M: anlewo:v1 已同步落盘（21 字段不变）
        opt 辅助通道（已经有 wx.miniProgram 才发；拿不到不加载、不等待）
            M->>W: postMessage({action:'anlewo:exit',v:1,nonce,ts,from,origin})
            Note right of W: 数据暂存；web-view 销毁时可能送达也可能不送达
        end
        M->>M: location.replace(exitReturnUrl())（恒为 liuyao 我的页）
        V-->>U: 同一 web-view 内跨域换页回 liuyao「我的」页
        opt 仅当 location.replace 本身失败
            M->>M: console.error + addNote 可见提示
            V-->>U: 留在游戏，看到「暂时回不去，请点小程序右上角关闭」
        end
        opt bindmessage 在销毁时触发（可能不送达）
            V->>V: onMessage(e) 逐条 isValidExitIntent(data, this.webOrigin)
            Note right of V: 合法则登记日志；不导航，不影响退出
        end
    end
```

---

## 5. 任务分解（按依赖顺序，≤5 个任务）

### 5.1 Required Packages（第三方依赖）

```
（无新增 npm 依赖）
```
- 微信 JSSDK 采用官方 CDN `https://res.wx.qq.com/open/js/jweixin-1.6.0.js`，**仅在小程序环境、点击退出且容器未注入时按需动态加载**。
- `Window.wx` 类型用 `src/types/env.d.ts` 手写最小声明，不引入 `@types/weixin-js-sdk`，保持构建体积与默认零网络请求。

### 5.2 任务列表

#### T01 —— 基础设施：通道模块 + 类型声明 + 存档 flush（P0）
- **源文件**：`src/app/miniprogram.ts`（新增）、`src/types/env.d.ts`（修改）、`src/app/store.ts`（修改）、`src/app/ks.ts`（修改）
- **依赖**：无
- **要点**：① 环境判断 `isInMiniProgram()`（UA + `__wxjs_environment`，浏览器恒 false）；② `getWx()` 零请求探测 + `ensureJSSDK()` 按需加载；③ `exitToMiniProgram()` 编排：flush → 有通道才 postMessage → `location.replace('https://liuyao.iwenxuai.com/?v=me')`；④ `flushSave()`（清 pending + 同步 persist）、`flushProgress()`（keepSpot + flushSave）；⑤ `Window.wx` 类型声明
- **验收点**：`tsc --noEmit` 通过；Node/浏览器环境下 `isInMiniProgram()` 返回 false；`flushSave()` 后 `localStorage['anlewo:v1']` 立即可读且字段仍为 21 个

#### T02 —— H5 交互：「归」入口 + 确认弹层 + 样式（P0）
- **源文件**：`src/app/Hud.tsx`（修改）、`src/app/ExitConfirm.tsx`（新增）、`src/app/styles/extra/exit.css`（新增）
- **依赖**：T01
- **要点**：① `Menu()` 两卷之后追加朱砂分隔线 + 「归」slip，仅 `isInMiniProgram()` 为真时渲染；② 局部 state 控制弹层；③ 独立确认组件（墨色遮罩 + 居中竹简卡片 + 双按钮 + Esc/遮罩关闭 + 焦点落「且住」）；④ 样式复用现有 CSS 变量，点区 ≥44px；⑤ 「归去」调用 `exitToMiniProgram()`
- **验收点**：普通浏览器打开菜单**无**「归」，体验零变化；小程序环境下「归」显示在菜单底部、朱砂色、有分隔线；弹层文案与原型一致；两个按钮 ≥44px；点「且住」/遮罩/Esc 均只关弹层不退出

#### T03 —— 小程序接收端：bindmessage + 协议校验（P1）
- **源文件**：`pages/webview/webview.wxml`（修改）、`pages/webview/webview.js`（修改）、`lib/exit-protocol.js`（新增）
- **依赖**：T01（协议常量对齐）
- **要点**：① `<web-view>` 加 `bindmessage="onMessage"`（不动其他结构）；② `onMessage(e)` 遍历 `e.detail.data`，用 `isValidExitIntent(msg, this.webOrigin)` 校验，合法则登记；③ 不导航、不弹窗、不 throw；④ 保留 `back: returnToStudy`
- **验收点**：开发者工具模拟 `bindmessage` 事件，合法协议被识别且有日志，伪造 origin / 过期 ts / 未知 action 均被忽略；原有 `binderror` 与返回书斋按钮功能不变

#### T04 —— 端到端联调、单测与回归清单（P1）
- **源文件**：`tests/unit/miniprogram.test.ts`（新增，按仓库实际单测目录调整）、`tests/play/exit.mjs`（新增，Playwright 冒烟）、`docs/EXIT.md`（新增，真机验收清单）
- **依赖**：T01、T02、T03
- **要点**：① 单测覆盖 `isInMiniProgram()` 的 UA 分支与 `isValidExitIntent()` 的六条校验；② 冒烟测试：浏览器环境无「归」、mock UA 后「归」可见且弹层文案正确；③ 输出真机验收清单（微信开发者工具 + iOS/Android 真机 + 浏览器回归）
- **验收点**：`npm test` 通过；`npm run build`（`tsc --noEmit && vite build`）通过；真机清单逐项打勾

### 5.3 Task Dependency Graph

```mermaid
graph LR
    T01["T01 基础设施<br/>通道模块+类型+flush"] --> T02["T02 H5 归入口<br/>+确认弹层+样式"]
    T01 --> T03["T03 小程序接收端<br/>bindmessage+协议校验"]
    T02 --> T04["T04 联调/单测<br/>+回归清单"]
    T03 --> T04
```

### 5.4 Shared Knowledge（工程师必读的跨端约定）

- **协议常量两端一致**：`action='anlewo:exit'`、`v=1`、`from='anlewo'`、时间窗 ±60s。改一处必须同步 `miniprogram.ts` 与 `lib/exit-protocol.js`。
- **退出落点**：`exitReturnUrl()` 恒返回 `LIUYAO_ME_URL = 'https://liuyao.iwenxuai.com/?v=me'`（referrer 仅作 liuyao host 兜底）；游戏在 `anlewo.iwenxuai.com`、liuyao H5 在 `liuyao.iwenxuai.com`，**跨域**，必须用绝对地址；`location.origin` 会回到安乐窝自己的根。`lib/route.js` 的 `returnToStudy()` 只服务 webview 页自己的「返回书斋」按钮，与『归』无关。
- **存档约定**：所有存档改动只经 `patch()`；退出前用 `flushProgress()` 主动落盘；`KEY='anlewo:v1'` 与 21 字段**任何情况下都不增不减**。
- **环境判断**：「归」显隐只看 `isInMiniProgram()` 同步结果；浏览器恒 false；不得用异步 `getEnv` 决定显隐（会闪现）。
- **零网络请求**：JSSDK 只在小程序环境、点击退出且未注入时加载；浏览器不加载、不发任何新请求。
- **红线文件**：`main.tsx` 两处入口 + 五连击调试面板行一行不改；`App.tsx` 不改（样式靠 glob 自动引入）。
- **退出导航独占**：小程序 `onMessage` 只登记不导航；退出导航由 H5 的 `location.replace('https://liuyao.iwenxuai.com/?v=me')` 独占。
- **文案固定**：弹层标题「欲归去？」、正文「此间进度已存，来日可再续游。」、次按钮「且住」、主按钮「归去」；不加 toast。

---

## 6. 存档与红线保障

### 6.1 是否需要 flush 存档：**需要，且是必须项**

- **事实**：`store.ts:232-236` 的 `saved.sub` 用 300ms 防抖写盘；`ks.ts:196-197` 虽在 `visibilitychange:hidden`/`pagehide` 调 `keepSpot()`，但它内部也是 `patch()` → 再走 300ms 防抖。小程序 web-view 被销毁时 JS 上下文可能来不及跑完定时器。
- **风险**：不 flush 时，最后一次位置/操作可能丢失，与弹层正文"此间进度已存"不符。
- **措施**：`exitToMiniProgram()` 第一步调用 `flushProgress()` = `keepSpot()`（写当前位置）+ `flushSave()`（清 pending、同步 `persist()`）。确认「归去」到 `location.replace('https://liuyao.iwenxuai.com/?v=me')` 之间存档已落盘。

### 6.2 21 字段不破坏

- `flushedSave()` **只调用现有 `persist()`**，序列化对象仍是 `saved.get()` 的 `Saved`，字段由 `Saved` 接口固定为 21 个（`store.ts:79-82`）。
- 不修改 `KEY`、`load()`、`DEFAULT`、`patch()` 签名；不加/删/改字段。
- 验收：`flushSave()` 前后 `JSON.parse(localStorage['anlewo:v1'])` 的 key 数量与集合完全一致。

### 6.3 同步入口两行与调试面板挂载行不碰

- `main.tsx:11`（`VITE_ANLEWO_SYNC`）、`main.tsx:14`（五连击面板）**零改动**；本方案新增逻辑全部在 `Hud.tsx` / `miniprogram.ts`，入口文件不引入任何新 import。
- 新增 `exit.css` 靠 `App.tsx:27` 既有 glob 引入，无需改 `App.tsx`。

### 6.4 默认零网络请求不被破坏

- 「归」在浏览器不渲染 → 用户无入口触发通道；`ensureJSSDK()` 内有 `if (!isInMiniProgram()) return false` 早退，**浏览器不会请求 JSSDK**。
- 不引入任何 npm 网络库；不改 `sync` / `ws` 相关链路。
- 唯一可能的新请求 = 小程序环境点击退出时按需加载微信官方 CDN 脚本；若容器已注入则连这条也没有。

---

## 7. 风险与待明确项

| # | 风险 | 影响 | 缓解措施 | 是否需用户拍板 |
| --- | --- | --- | --- | --- |
| 1 | **postMessage 时机不确定**：只在后退/销毁/分享/复制链接送达，非实时 | 若误用它做退出触发会失效 | 退出主路径直接 `location.replace('https://liuyao.iwenxuai.com/?v=me')` 跨域回 liuyao「我的」；postMessage 仅辅助登记；已在 1.1 说明各备选不可行 | ✅ 已拍板采用本方案 |
| 2 | **`wx.miniProgram` 是否自动注入不确定** | 影响是否需加载 JSSDK | `getWx()` 先探测；无则仅小程序内按需加载 `jweixin-1.6.0.js`；两种写法都可用 | ⚠️ 需真机验证注入行为，但方案已兼容两种，无需拍板 |
| 3 | **业务域名 / JSSDK 配置** | 域名未配置则 web-view 打不开或 JSSDK 失效 | 确认 H5 域名已在小程序后台"业务域名"白名单；JSSDK 走官方 CDN 无需签名配置（web-view 内 miniProgram 接口无需 config） | ✅ 需管理员确认业务域名已配置 |
| 4 | **iOS / Android 差异**：iOS 偶发 JSSDK 调用无响应 | 个别 iOS 设备点「归去」无反应 | 官方建议 src 后加 `#wechat_redirect`；本方案默认不改 src，真机复现后在 `webview.js` src 拼接处定点处理；另有 `location.replace` 跨域换页兜底 | ⚠️ 真机验证后再定是否加 `#wechat_redirect` |
| 5 | **`hideHomeButton()` 与系统返回的交互** | 已隐藏原生首页按钮，用户无原生返回入口 | 这正是「归」存在的意义；保留 `wx.hideHomeButton()` 不动；「归」提供显式返回；系统手势返回仍走原有页面栈 | 否 |
| 6 | **独立 H5 无小程序宿主时降级** | 按钮误显会导致点击无效 | `isInMiniProgram()` 严格 UA 判定，浏览器恒 false；`ensureJSSDK()` 浏览器早退；菜单无「归」，体验零变化 | 否 |
| 7 | **误触与二次确认** | 退出是破坏性导航 | 必须二次确认；焦点初始落「且住」；Esc/遮罩可取消；无 toast 打断；点区 ≥44px 防点偏 | 否 |
| 8 | **跨仓库约定漂移**（协议常量、落点 URL） | 一端改另一端忘改导致失效 | 常量集中 + Shared Knowledge 文档化 + T04 单测锁定 | 否 |
| 9 | **开发者工具 UA 差异** | 工具里可能不显示「归」影响调试 | 以真机为准；工具里可用 `__wxjs_environment` 或临时调试开关验证 | 否 |

### 7.1 Anything UNCLEAR（需在实施前澄清）

1. `wx.miniProgram` 在当前微信版本 web-view 中是否默认注入 —— 真机验证（方案已兼容两种，不阻塞开发）。
2. 微信开发者工具 web-view UA 是否含 `miniProgram` —— 影响工具内可见性，不影响真机。
3. entry 有 home/study/experience/companion 四类落点；产品要求「退出直接到进入体验的页面」—— 已按跨域 `location.replace('https://liuyao.iwenxuai.com/?v=me')` 实现，不再与小程序页面栈/entry 相关。
4. 是否需要在小程序端记录退出埋点（当前设计为 `console.info` 占位）—— 若有无埋点系统需产品/数据侧确认具体上报目标。

---

## 8. 测试与验收清单

### 8.1 工程师自检（提交前）

- [ ] `npm run typecheck`（= `tsc --noEmit`）通过，无新增类型错误。
- [ ] `npm test` 通过：`isInMiniProgram()` 在 `miniProgram`+`MicroMessenger` UA 下 true，普通 UA / 空 UA 下 false；`isValidExitIntent()` 六条校验各有正反例。
- [ ] `npm run build` 通过，产物无异常。
- [ ] 普通浏览器打开：菜单**无**「归」，Network 面板**无** `res.wx.qq.com` 请求（零请求红线）。
- [ ] mock UA 为小程序：菜单底部出现朱砂「归」+ 分隔线；点开弹层文案与原型逐字一致；按钮 ≥44px。
- [ ] 点「且住」/遮罩/Esc：仅关弹层，无存档/网络副作用，游戏继续。
- [ ] `flushSave()` 单测：调用后 `localStorage['anlewo:v1']` 立即更新，key 数量仍为 21。
- [ ] `main.tsx`、`App.tsx`、`lib/route.js`、存档 21 字段 git diff 为空。

### 8.2 QA 真机验证

**微信开发者工具**
- [ ] 从「我的」页点「进入体验」打开 webview → 游戏内「册」→「归」可见。
- [ ] 点「归」→ 弹层出现；点「且住」留在游戏；点「归去」跨域回到 liuyao「我的」。
- [ ] 模拟 `bindmessage`：工具里在 webview 右键调试，注入合法/伪造消息，确认只登记不导航、无二次后退。
- [ ] 原有 `binderror` 错误页与"返回书斋"按钮功能不变。

**真机 iOS / Android（微信）**
- [ ] 入口四类（home/study/experience/companion）进入游戏，「归」均可见可用。
- [ ] 点「归去」：存档不丢（重进游戏从上次位置继续），跨域换页回到 `https://liuyao.iwenxuai.com/?v=me`。
- [ ] 从 home/study/experience/companion 任意入口退出，都跨域回到 `liuyao.iwenxuai.com/?v=me`（不随入口/来源页变化）。本版不换小程序页面栈，guardPage 与退出无关。
- [ ] iOS 上若「归去」无响应 → 验证是否需要 `#wechat_redirect`（风险 #4）。
- [ ] 弱网/无网：点击退出后行为可接受（本地存档已落盘，返回不依赖网络）。

**浏览器回归（独立 H5）**
- [ ] Chrome / Safari 桌面与移动：菜单无「归」，无任何新网络请求，原有玩法、存档、弹层、册页全部正常。
- [ ] `ui=0` 截图模式不受影响。

### 8.3 验收判定标准

1. 功能：微信小程序内「归」可一键跨域换页回 `https://liuyao.iwenxuai.com/?v=me`；浏览器完全无感。
2. 安全：伪造/过期/跨域的 postMessage 被忽略；无双重后退。
3. 存档：退出前后 `anlewo:v1` 21 字段不变且不丢进度。
4. 红线：`main.tsx` 两行入口与调试面板行零改动；默认零网络请求成立。
5. 体验：二次确认、文案一致、点区 ≥44px、无多余 toast。
