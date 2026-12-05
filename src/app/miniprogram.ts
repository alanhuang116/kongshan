/**
 * 微信小程序 web-view 的通道：判断是不是小程序、按需拿到 wx.miniProgram、编排「归去」。
 *
 * 三条要紧的规矩：
 *   1. 浏览器/独立 H5 里一律不显「归」，也**不发任何 JSSDK 请求**；小程序里则一进页面就预加载，别等点退出那一刻。
 *   2. 退出这件事由 H5 的 navigateBack 独占；postMessage 只作来源登记（它在小程序后退/销毁时才送达），
 *      小程序端 onMessage 绝不再次导航，否则会二次后退把书斋页也弹掉。
 *   3. 退出绝不静默失败：通道拿不到要报错并给用户看得见的提示；navigateBack 没生效要超时兜底 reLaunch。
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
  navigateBack(opts?: { delta?: number; fail?: (e: unknown) => void; complete?: () => void }): void;
  reLaunch(opts: { url: string; fail?: (e: unknown) => void }): void;
  postMessage(opts: { data: ExitIntent }): void;
  getEnv?(cb: (res: { miniprogram: boolean }) => void): void;
}

/** navigateBack 失败/超时时的落点，与 lib/route.js 的 fallback 一致 */
export const EXIT_FALLBACK_URL = '/pages/shu/index?stay=1';
const JSSDK_URL = 'https://res.wx.qq.com/open/js/jweixin-1.6.0.js';
const SCRIPT_ID = 'anlewo-jweixin';
/** JSSDK 加载上限；失败不缓存，下一次点「归去」还能重试 */
const JSSDK_TIMEOUT_MS = 4500;
/** script.onload 之后 jweixin 可能还要异步把 miniProgram 挂到 wx 上，短轮询等它 */
const WX_POLL_MS = 50;
const WX_READY_MS = 600;
/** navigateBack 若迟迟没把 web-view 收走（fail 在某些微信版本不触发），直接 reLaunch */
const NAV_TIMEOUT_MS = 800;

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

/** 完全拿不到通道时：打明原因 + 给用户看得见的提示，绝不静默 return */
function noBridge(): void {
  if (!isInMiniProgram()) {
    console.error('[anlewo] 退出未执行：非小程序环境');
    return;
  }
  console.error('[anlewo] 退出未执行：wx.miniProgram 通道不可用（JSSDK 加载失败/超时或被拦截）');
  // 只用看得见的文字兜底，不碰 history.back()：web-view 的 history 里常有交接跳转，
  // 一退就把游戏页整个换掉，连提示都来不及看见，用户只会觉得又"静默失败"了。
  try { addNote('暂时回不去，请点小程序右上角关闭', 'warn'); } catch { /* 提示出不来也已打明了原因 */ }
}

/**
 * 「归去」的完整编排：先同步落盘，再登记来源，最后真正退出。
 * navigateBack 成功即离开；fail 或 800ms 仍未离开，都用 reLaunch 兜底（一个 flag 防重复导航）。
 */
export async function exitToMiniProgram(): Promise<void> {
  flushProgress();                          // ① 存档先落盘，弹层那句「已存」才属实
  const ready = await ensureJSSDK();        // ② 小程序里早已预加载，这里通常立刻就绪
  const wx = getWx();
  if (!ready || !wx) { noBridge(); return; }
  try {
    wx.postMessage({ data: exitIntent() }); // ③ 辅助埋点；小程序后退/销毁时才送达
  } catch (err) {
    console.error('[anlewo] 退出意图登记失败（不挡退出）', err);
  }
  let navigated = false;
  const fallback = (): void => {
    if (navigated) return;
    navigated = true;
    try { wx.reLaunch({ url: EXIT_FALLBACK_URL }); }
    catch (err) { console.error('[anlewo] reLaunch 也失败', err); }
  };
  try {
    wx.navigateBack({ delta: 1, fail: fallback });  // ④ 即时返回
  } catch (err) {
    console.error('[anlewo] navigateBack 抛错，直接兜底', err);
    fallback();
    return;
  }
  setTimeout(() => {
    if (navigated) return;
    // 页面真的被收走时 visibilityState 会变 hidden；没变说明 navigateBack 没生效
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (hidden) return;
    console.error('[anlewo] navigateBack 800ms 未生效，改用 reLaunch 兜底');
    fallback();
  }, NAV_TIMEOUT_MS);
}
