/**
 * 微信小程序 web-view 的通道：判断是不是小程序、按需拿到 wx.miniProgram、编排「归去」。
 *
 * 两条要紧的规矩：
 *   1. 浏览器/独立 H5 里一律不显「归」，也**不发任何 JSSDK 请求**——脚本只在小程序里、点退出时才加载。
 *   2. 退出这件事由 H5 的 navigateBack 独占；postMessage 只作来源登记（它在小程序后退/销毁时才送达），
 *      小程序端 onMessage 绝不再次导航，否则会二次后退把书斋页也弹掉。
 */
import { flushProgress } from './ks';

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

/** navigateBack 失败（页面栈只有一层）时的落点，与 lib/route.js 的 fallback 一致 */
export const EXIT_FALLBACK_URL = '/pages/shu/index?stay=1';
const JSSDK_URL = 'https://res.wx.qq.com/open/js/jweixin-1.6.0.js';
const SCRIPT_ID = 'anlewo-jweixin';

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
/** 容器没注入时才加载官方 JSSDK；非小程序直接 false，浏览器一行网络请求都不会有 */
export function ensureJSSDK(): Promise<boolean> {
  if (!isInMiniProgram()) return Promise.resolve(false);
  if (getWx()) return Promise.resolve(true);
  if (loading) return loading;
  if (typeof document === 'undefined') return Promise.resolve(false);
  loading = new Promise<boolean>((resolve) => {
    const old = document.getElementById(SCRIPT_ID);
    if (old) {
      // 已经挂过（别处引入过）：等它把 wx 挂上来，加载失败就当没有通道
      const done = () => resolve(!!getWx());
      old.addEventListener('load', done, { once: true });
      old.addEventListener('error', done, { once: true });
      setTimeout(done, 3000);
      return;
    }
    const s = document.createElement('script');
    s.id = SCRIPT_ID;
    s.src = JSSDK_URL;
    s.async = true;
    s.onload = () => resolve(!!getWx());
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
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
 * 「归去」的完整编排：先同步落盘，再登记来源，最后真正退出。
 * 落盘失败也不能挡住返回——persist() 自己会记下写盘状态，不往外抛。
 */
export async function exitToMiniProgram(): Promise<void> {
  flushProgress();                         // ① 存档先落盘，弹层那句「已存」才属实
  const ready = await ensureJSSDK();       // ② 只在小程序里按需拿通道
  const wx = getWx();
  if (!ready || !wx) return;               // 非小程序：点了也不该发生（按钮本就不显）
  try {
    wx.postMessage({ data: exitIntent() }); // ③ 辅助埋点；小程序后退/销毁时才送达
  } catch { /* 登记失败不挡退出 */ }
  wx.navigateBack({                         // ④ 即时返回，页面栈只有一层时兜底回书斋
    delta: 1,
    fail: () => {
      try { wx.reLaunch({ url: EXIT_FALLBACK_URL }); } catch { /* 没有更深的兜底了 */ }
    },
  });
}
