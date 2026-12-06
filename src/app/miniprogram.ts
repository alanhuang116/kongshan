/**
 * 微信小程序 web-view 的通道：判断是不是小程序、按需拿到 wx.miniProgram、编排「归去」。
 *
 * 三条要紧的规矩：
 *   1. 浏览器/独立 H5 里一律不显「归」，也**不发任何 JSSDK 请求**；小程序里则一进页面就预加载，别等点退出那一刻。
 *   2. 游戏在 `anlewo.iwenxuai.com`，liuyao H5 在 `liuyao.iwenxuai.com`（**跨域**）：退出 = 存盘 → 尽力埋点
 *      → `location.replace('https://liuyao.iwenxuai.com/?v=me')` 回 liuyao「我的」页；不需要小程序导航能力。
 *      postMessage 只作来源登记，小程序端 onMessage 绝不导航。
 *   3. 退出绝不静默失败：跨域换页不需要小程序能力，只有 `location.replace` 本身失败才给用户看得见的提示。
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
  postMessage(opts: { data: ExitIntent }): void;
}

const JSSDK_URL = 'https://res.wx.qq.com/open/js/jweixin-1.6.0.js';
const SCRIPT_ID = 'anlewo-jweixin';
/** JSSDK 加载上限；失败不缓存，下一次点「归去」还能重试 */
const JSSDK_TIMEOUT_MS = 4500;
/** script.onload 之后 jweixin 可能还要异步把 miniProgram 挂到 wx 上，短轮询等它 */
const WX_POLL_MS = 50;
const WX_READY_MS = 600;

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
 * 注意：这是给 Hud 进页面时预加载用的；点「归去」不再等它——同域换页不需要小程序能力。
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
      // 当场写 null 会被随后的赋值覆盖，把一次失败永久缓存下来。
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

/** liuyao H5 的「我的」页。游戏在 anlewo.iwenxuai.com，与 liuyao 跨域，必须用绝对地址；
 *  用 location.origin 会跳回安乐窝自己的根，等于没退出。 */
export const LIUYAO_ME_URL = 'https://liuyao.iwenxuai.com/?v=me';

/**
 * 「归去」落点：跨域回 liuyao H5 的「我的」页（绝对地址）。
 * referrer 只能作弱兜底：跨域默认只带 origin（strict-origin-when-cross-origin，?v=me 会被抹掉），
 * 所以按 host 认 liuyao，再自己补 /?v=me。
 */
export function exitReturnUrl(): string {
  try {
    const ref = typeof document !== 'undefined' ? document.referrer : '';
    if (ref) {
      const u = new URL(ref);
      if (u.protocol === 'https:' && /(^|\.)iwenxuai\.com$/i.test(u.hostname) && /^liuyao\./i.test(u.hostname)) {
        return u.origin + '/?v=me';
      }
    }
  } catch { /* referrer 不可解析就用常量 */ }
  return LIUYAO_ME_URL;
}

/**
 * 「归去」的完整编排：先同步落盘，再尽力埋点，最后跨域换页回 liuyao「我的」页。
 * 不等 JSSDK、不走小程序页面栈导航：跨域换页不需要小程序能力。
 */
export async function exitToMiniProgram(): Promise<void> {
  flushProgress();                          // ① 存档先落盘，弹层那句「已存」才属实
  // 浏览器/独立 H5 不该有「归」；双保险：不在小程序里就只记日志、不导航
  if (!isInMiniProgram()) { console.error('[anlewo] 退出未执行：非小程序环境'); return; }
  // ② 埋点尽力而为：已经拿到通道就发，拿不到不加载、不等待、不挡换页
  const wx = getWx();
  if (wx) {
    try { wx.postMessage({ data: exitIntent() }); }
    catch (err) { console.error('[anlewo] 退出意图登记失败（不挡退出）', err); }
  }
  // ③ 跨域换页回 liuyao「我的」
  try { location.replace(exitReturnUrl()); }
  catch (err) {
    console.error('[anlewo] location.replace 失败', err);
    try { addNote('暂时回不去，请点小程序右上角关闭', 'warn'); } catch { /* 提示出不来也已打明原因 */ }
  }
}
