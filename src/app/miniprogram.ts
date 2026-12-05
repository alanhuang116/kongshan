/**
 * 微信小程序 web-view 的通道：判断是不是小程序、按需拿到 wx.miniProgram、编排「归去」。
 *
 * 三条要紧的规矩：
 *   1. 浏览器/独立 H5 里一律不显「归」，也**不发任何 JSSDK 请求**；小程序里则一进页面就预加载，别等点退出那一刻。
 *   2. 游戏与 liuyao H5 同域、同 web-view：退出优先用 `navigateBack`，退不动时用 `location.replace`
 *      在同一 web-view 内换页回来源页（默认「我的」页 /?v=me）；postMessage 只作来源登记，小程序端 onMessage 绝不导航。
 *   3. 退出绝不静默失败：同域换页不需要小程序能力，只有 `location.replace` 本身失败才给用户看得见的提示。
 */
import { flushProgress } from './ks';
import { addNote } from './store';

/** 退出意图：与小程序 lib/exit-protocol.js 的校验逐项对齐（改一处要同步两处） */
export interface ExitIntent {
  action: 'anlewo:exit';
  v: 1;
  nonce: string;
  ts: number;
  from: 'anlewo';
  origin: string;
}

/** 只声明真正用到的微信接口，不引 @types/weixin-js-sdk */
export interface WxMiniProgram {
  navigateBack(opts?: { delta?: number; fail?: (e: unknown) => void }): void;
  postMessage(opts: { data: ExitIntent }): void;
  getEnv?(cb: (res: { miniprogram: boolean }) => void): void;
}

const JSSDK_URL = 'https://res.wx.qq.com/open/js/jweixin-1.6.0.js';
const SCRIPT_ID = 'anlewo-jweixin';
/** JSSDK 加载上限；失败不缓存，下一次点「归去」还能重试 */
const JSSDK_TIMEOUT_MS = 4500;
/** script.onload 之后 jweixin 可能还要异步把 miniProgram 挂到 wx 上，短轮询等它 */
const WX_POLL_MS = 50;
const WX_READY_MS = 600;
/** navigateBack 迟迟没离开页面栈时，改走同域换页 */
const BACK_TIMEOUT_MS = 600;

/** 同步判定，render 时决定「归」显不显；UA 为主、__wxjs_environment 为辅 */
export function isInMiniProgram(): boolean {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const env = typeof window !== 'undefined' ? window.__wxjs_environment : undefined;
  return (/miniProgram/i.test(ua) && /MicroMessenger/i.test(ua)) || env === 'miniprogram';
}

/** 优先复用容器注入的对象：零请求、零等待 */
export function getWx(): WxMiniProgram | null {
  if (typeof window === 'undefined') return null;
  return (window.wx?.miniProgram as WxMiniProgram | undefined) ?? null;
}

let loading: Promise<boolean> | null = null;
/**
 * 拿到 wx.miniProgram：已注入就直接用；否则只在小程序里加载官方 JSSDK。
 * 新建 script 分支有超时 + onload 后的就绪轮询；任何失败/超时都清掉 loading 并移除坏 script，保证可重试。
 */
export function ensureJSSDK(): Promise<boolean> {
  if (!isInMiniProgram()) return Promise.resolve(false);
  if (getWx()) return Promise.resolve(true);
  if (loading) return loading;
  if (typeof document === 'undefined') return Promise.resolve(false);
  loading = new Promise<boolean>((resolve) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let created: HTMLScriptElement | null = null;
    const clearTimers = (): void => {
      if (timer !== null) { clearTimeout(timer); timer = null; }
      if (pollTimer !== null) { clearTimeout(pollTimer); pollTimer = null; }
    };
    const finish = (ok: boolean): void => {
      if (done) return;
      done = true;
      clearTimers();
      // 清空放到微任务里：executor 是同步跑的，此刻外层 `loading = new Promise(...)` 还没赋值，
      // 当场写 null 会被随后的赋值覆盖，把一次失败永久缓存下来（真机上就表现为再也退不出去）。
      void Promise.resolve().then(() => { loading = null; });
      if (!ok && created) {
        try { created.remove(); } catch { /* 环境没有 remove 也无妨 */ }
      }
      resolve(ok);
    };
    /** onload 后短轮询，等 wx.miniProgram 真正挂上来 */
    const waitReady = (): void => {
      const deadline = Date.now() + WX_READY_MS;
      const tick = (): void => {
        if (getWx()) { finish(true); return; }
        if (Date.now() >= deadline) { finish(false); return; }
        pollTimer = setTimeout(tick, WX_POLL_MS);
      };
      tick();
    };
    const fail = (): void => finish(false);
    const old = document.getElementById(SCRIPT_ID);
    if (old) {
      old.addEventListener('load', waitReady, { once: true });
      old.addEventListener('error', fail, { once: true });
      timer = setTimeout(fail, JSSDK_TIMEOUT_MS);
      return;
    }
    created = document.createElement('script');
    created.id = SCRIPT_ID;
    created.src = JSSDK_URL;
    created.async = true;
    created.onload = waitReady;
    created.onerror = fail;
    timer = setTimeout(fail, JSSDK_TIMEOUT_MS);
    document.head.appendChild(created);
  });
  return loading;
}

/** 当前这一下退出意图；nonce 13 位时间戳 + 10 位随机串，落在校验要求的 8–64 位内 */
function exitIntent(): ExitIntent {
  const ts = Date.now();
  return {
    action: 'anlewo:exit',
    v: 1,
    nonce: `${ts}-${Math.random().toString(36).slice(2, 12)}`,
    ts,
    from: 'anlewo',
    origin: typeof location !== 'undefined' ? location.origin : '',
  };
}

/**
 * 退出回跳：优先用进来时的来源页（同源且是 H5 根路径，如 /?v=me、/?v=journal、/），
 * 取不到就用「我的」页 /?v=me。游戏与 liuyao H5 同域，同一 web-view 内换页即可。
 */
export function exitReturnUrl(): string {
  const base = typeof location !== 'undefined' ? location.origin : '';
  try {
    const ref = typeof document !== 'undefined' ? document.referrer : '';
    if (ref) {
      const u = new URL(ref);
      // 必须带 v= 房间参数才认：H5 用 pushState 切到「我的」时 referrer 只记文档加载时的 `/`，
      // 那种情况要回 /?v=me，不能退回首页。
      if (u.origin === base && u.pathname === '/' && /[?&]v=/.test(u.search)) return u.href;
    }
  } catch { /* referrer 不可解析就退回默认 */ }
  return base ? new URL('/?v=me', base).href : '/?v=me';
}

/**
 * 「归去」的完整编排：先同步落盘，再登记来源，最后回 liuyao H5。
 * 优先 navigateBack（真的有多一层页面栈时）；退不动（fail / 600ms 没离开）就在同一 web-view 内换页。
 * JSSDK 拿不到也照样换页——同域换页不需要小程序能力。
 */
export async function exitToMiniProgram(): Promise<void> {
  flushProgress();                          // ① 存档先落盘，弹层那句「已存」才属实
  // 浏览器/独立 H5 不该有「归」；双保险：不在小程序里就只记日志、不导航
  if (!isInMiniProgram()) { console.error('[anlewo] 退出未执行：非小程序环境'); return; }
  const target = exitReturnUrl();
  let navigated = false;
  const goHome = (why: string): void => {
    if (navigated) return;
    navigated = true;
    console.info(`[anlewo] 退出改走同域换页：${why} → ${target}`);
    try { location.replace(target); }
    catch (err) {
      console.error('[anlewo] location.replace 失败', err);
      try { addNote('暂时回不去，请点小程序右上角关闭', 'warn'); } catch { /* 提示出不来也已打明了原因 */ }
    }
  };
  // ② 先拿通道（已预加载则立刻就绪）；拿不到就直接换页，不把「通道不可用」当主结果
  const ready = await ensureJSSDK();
  const wx = getWx();
  if (!ready || !wx) { goHome('wx.miniProgram 通道不可用（JSSDK 加载失败/超时或被拦截）'); return; }
  try {
    wx.postMessage({ data: exitIntent() }); // ③ 辅助埋点；小程序后退/销毁时才送达
  } catch (err) {
    console.error('[anlewo] 退出意图登记失败（不挡退出）', err);
  }
  try {
    wx.navigateBack({ delta: 1, fail: () => goHome('navigateBack 失败，栈里没有可退的页') });
  } catch (err) {
    console.error('[anlewo] navigateBack 抛错', err);
    goHome('navigateBack 抛错');
    return;
  }
  // 真机上同域换页进来的页面栈只有一层，navigateBack 可能既不 success 也不 fail：600ms 后自己换页
  setTimeout(() => { if (!navigated) goHome('navigateBack 600ms 未离开页面栈'); }, BACK_TIMEOUT_MS);
}
