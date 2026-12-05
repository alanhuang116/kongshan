/**
 * 「归去」通道的契约守卫：环境显隐、协议字段、flush→导航的顺序、存档 21 字段，
 * 退出同域换页回 liuyao H5 来源页（默认 /?v=me），以及 JSSDK 失败/超时可重试、退出绝不静默失败。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { calls, store } = vi.hoisted(() => {
  const calls: string[] = [];
  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); calls.push('setItem'); },
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
  };
  return { calls, store };
});
// 退出编排只关心「先落盘再导航」；flushProgress 自身的行为由 store/ks 的现有测试负责
vi.mock('../../src/app/ks', () => ({ flushProgress: () => { calls.push('flushProgress'); } }));

import { ensureJSSDK, exitReturnUrl, exitToMiniProgram, getWx, isInMiniProgram } from '../../src/app/miniprogram';
import { flushSave, patch, ui } from '../../src/app/store';

const MINI_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) miniProgram MicroMessenger/8.0.40';
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36';
const ORIGIN = 'https://anlewo.test';
const GAME_URL = ORIGIN + '/bmRuLwwjwn/';

const loc = { origin: ORIGIN, href: GAME_URL, replace: vi.fn() };

/** 一套够用的 DOM 桩：script 的 onload/onerror 由测试自己触发；referrer 可按用例改 */
const domStub = () => {
  const script = {
    id: '', src: '', async: false,
    onload: null as null | (() => void), onerror: null as null | (() => void),
    remove: vi.fn(), addEventListener: vi.fn(),
  };
  const doc = {
    createElement: vi.fn(() => script),
    getElementById: vi.fn(() => null),
    head: { appendChild: vi.fn() },
    referrer: '',
  };
  vi.stubGlobal('document', doc);
  return { script, doc };
};
const miniWindow = (extra: Record<string, unknown> = {}) => vi.stubGlobal('window', {
  setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
  ...extra,
});

beforeEach(() => {
  calls.length = 0;
  store.clear();
  loc.replace.mockClear();
  loc.href = GAME_URL;
  vi.stubGlobal('navigator', { userAgent: BROWSER_UA });
  vi.stubGlobal('window', {});
  vi.stubGlobal('location', loc);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('小程序环境判断', () => {
  it('miniProgram + MicroMessenger 才认小程序', () => {
    vi.stubGlobal('navigator', { userAgent: MINI_UA });
    expect(isInMiniProgram()).toBe(true);
  });
  it('普通浏览器、只有其一、空 UA 都不认', () => {
    expect(isInMiniProgram()).toBe(false);
    vi.stubGlobal('navigator', { userAgent: 'miniProgram/1.0' });
    expect(isInMiniProgram()).toBe(false);
    vi.stubGlobal('navigator', { userAgent: 'MicroMessenger/8.0' });
    expect(isInMiniProgram()).toBe(false);
    vi.stubGlobal('navigator', { userAgent: '' });
    expect(isInMiniProgram()).toBe(false);
    vi.stubGlobal('navigator', undefined);
    expect(isInMiniProgram()).toBe(false);
  });
  it('__wxjs_environment 可以兜底', () => {
    vi.stubGlobal('window', { __wxjs_environment: 'miniprogram' });
    expect(isInMiniProgram()).toBe(true);
  });
});

describe('exitReturnUrl：同域换页的落点', () => {
  it('无 referrer 时回「我的」/?v=me', () => {
    domStub();
    expect(exitReturnUrl()).toBe(ORIGIN + '/?v=me');
  });
  it('同源根路径的 referrer 原样回去（/?v=journal）', () => {
    const { doc } = domStub();
    doc.referrer = ORIGIN + '/?v=journal';
    expect(exitReturnUrl()).toBe(ORIGIN + '/?v=journal');
  });
  it('referrer 只有根路径（无 v=）时仍回 /?v=me，不回首页', () => {
    const { doc } = domStub();
    doc.referrer = ORIGIN + '/';
    expect(exitReturnUrl()).toBe(ORIGIN + '/?v=me');
  });
  it('跨源或非根路径的 referrer 不采用，退回 /?v=me', () => {
    const { doc } = domStub();
    doc.referrer = 'https://evil.test/?v=journal';
    expect(exitReturnUrl()).toBe(ORIGIN + '/?v=me');
    doc.referrer = ORIGIN + '/bmRuLwwjwn/';
    expect(exitReturnUrl()).toBe(ORIGIN + '/?v=me');
  });
});

describe('通道探测', () => {
  it('优先复用注入的 wx.miniProgram，不建 script', async () => {
    const bridge = { navigateBack: vi.fn(), postMessage: vi.fn() };
    vi.stubGlobal('navigator', { userAgent: MINI_UA });
    miniWindow({ wx: { miniProgram: bridge } });
    const { doc } = domStub();
    expect(getWx()).toBe(bridge);
    expect(await ensureJSSDK()).toBe(true);
    expect(doc.createElement).not.toHaveBeenCalled();
  });
  it('普通浏览器不加载 JSSDK、不发请求', async () => {
    const { doc } = domStub();
    expect(await ensureJSSDK()).toBe(false);
    expect(doc.createElement).not.toHaveBeenCalled();
  });
});

describe('归去编排', () => {
  const bridge = () => {
    const api = {
      navigateBack: vi.fn(() => { calls.push('navigateBack'); }),
      reLaunch: vi.fn(() => { calls.push('reLaunch'); }),
      postMessage: vi.fn(() => { calls.push('postMessage'); }),
    };
    vi.stubGlobal('navigator', { userAgent: MINI_UA });
    miniWindow({ wx: { miniProgram: api } });
    return api;
  };
  it('主路径：flushProgress → postMessage → navigateBack；不换页、不 reLaunch', async () => {
    vi.useFakeTimers();
    const api = bridge();
    await exitToMiniProgram();
    expect(calls[0]).toBe('flushProgress');
    expect(calls.indexOf('flushProgress')).toBeLessThan(calls.indexOf('postMessage'));
    expect(calls.indexOf('postMessage')).toBeLessThan(calls.indexOf('navigateBack'));
    type IntentShape = { action: string; v: number; from: string; origin: string; ts: number; nonce: string };
    const posts = api.postMessage.mock.calls as unknown as Array<[{ data: IntentShape }]>;
    expect(api.postMessage).toHaveBeenCalledTimes(1);
    const intent = posts[0][0].data;
    expect(intent.action).toBe('anlewo:exit');
    expect(intent.v).toBe(1);
    expect(intent.from).toBe('anlewo');
    expect(intent.origin).toBe(ORIGIN);
    expect(intent.ts).toBeGreaterThan(Date.now() - 60000);
    expect(intent.nonce).toMatch(/^\d{13}-[0-9a-z]{8,12}$/);
    expect(intent.nonce.length).toBeGreaterThanOrEqual(8);
    expect(intent.nonce.length).toBeLessThanOrEqual(64);
    expect(api.navigateBack).toHaveBeenCalledTimes(1);
    expect(api.reLaunch).not.toHaveBeenCalled();
    expect(loc.replace).not.toHaveBeenCalled();
    expect(loc.href).toBe(GAME_URL);
  });
  it('navigateBack fail：location.replace 回 /?v=me', async () => {
    vi.useFakeTimers();
    const api = bridge();
    await exitToMiniProgram();
    type NavCall = [{ delta?: number; fail?: (e: unknown) => void }];
    const navs = api.navigateBack.mock.calls as unknown as NavCall[];
    navs[0][0].fail?.(new Error('no stack'));
    expect(loc.replace).toHaveBeenCalledTimes(1);
    expect(String(loc.replace.mock.calls[0][0])).toContain('/?v=me');
    // 迟到的 600ms 定时器不会再换一次
    await vi.advanceTimersByTimeAsync(700);
    expect(loc.replace).toHaveBeenCalledTimes(1);
  });
  it('navigateBack 600ms 没离开页面栈：超时换页且只一次', async () => {
    vi.useFakeTimers();
    const api = bridge(); // navigateBack 不 success 也不 fail
    await exitToMiniProgram();
    expect(api.navigateBack).toHaveBeenCalledTimes(1);
    expect(loc.replace).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(650);
    expect(loc.replace).toHaveBeenCalledTimes(1);
    expect(String(loc.replace.mock.calls[0][0])).toContain('/?v=me');
    type NavCall = [{ fail?: (e: unknown) => void }];
    const navs = api.navigateBack.mock.calls as unknown as NavCall[];
    navs[0][0].fail?.(new Error('late fail'));
    expect(loc.replace).toHaveBeenCalledTimes(1);
  });
  it('登记失败不挡退出', async () => {
    vi.useFakeTimers();
    const api = bridge();
    api.postMessage.mockImplementation(() => { throw new Error('no bridge'); });
    await exitToMiniProgram();
    expect(api.navigateBack).toHaveBeenCalledTimes(1);
  });
  it('JSSDK 拿不到也照样 location.replace，不把「暂时回不去」当主结果', async () => {
    vi.stubGlobal('navigator', { userAgent: MINI_UA });
    miniWindow(); // 没有注入 wx；node 里没有 document → ensureJSSDK 直接 false
    await exitToMiniProgram();
    expect(loc.replace).toHaveBeenCalledTimes(1);
    expect(String(loc.replace.mock.calls[0][0])).toContain('/?v=me');
    expect(ui.get().notes.some((n) => n.text.includes('暂时回不去'))).toBe(false);
  });
  it('referrer 是同源 /?v=journal 时回那一页', async () => {
    vi.useFakeTimers();
    const api = bridge();
    const { doc } = domStub();
    doc.referrer = ORIGIN + '/?v=journal';
    await exitToMiniProgram();
    type NavCall = [{ fail?: (e: unknown) => void }];
    const navs = api.navigateBack.mock.calls as unknown as NavCall[];
    navs[0][0].fail?.(new Error('no stack'));
    expect(loc.replace).toHaveBeenCalledWith(ORIGIN + '/?v=journal');
  });
  it('非小程序环境：不导航、不弹提示，只 console.error', async () => {
    const api = { navigateBack: vi.fn(), postMessage: vi.fn() };
    vi.stubGlobal('window', { wx: { miniProgram: api } });
    await exitToMiniProgram();
    expect(loc.replace).not.toHaveBeenCalled();
    expect(api.navigateBack).not.toHaveBeenCalled();
    expect(api.postMessage).not.toHaveBeenCalled();
    expect(ui.get().notes.some((n) => n.text.includes('暂时回不去'))).toBe(false);
    expect(vi.mocked(console.error).mock.calls.some((c) => String(c[0]).includes('非小程序环境'))).toBe(true);
    expect(calls).toEqual(['flushProgress']);
  });
});

describe('JSSDK 健壮化', () => {
  it('新建 script 加载失败：报错 + 可重试（不静默 return）', async () => {
    vi.stubGlobal('navigator', { userAgent: MINI_UA });
    miniWindow();
    const { script, doc } = domStub();
    // 每次 appendChild 立刻按失败回调：让「加载失败」与「点归去时的重试」都能当场结束，不留悬着的定时器
    doc.head.appendChild.mockImplementation((s: typeof script) => { s.onerror?.(); });
    const first = ensureJSSDK();
    expect(await first).toBe(false);
    expect(doc.createElement).toHaveBeenCalledTimes(1);
    expect(script.remove).toHaveBeenCalled();

    // 点「归去」时会重试一次加载 → loading 没被缓存成失败
    await exitToMiniProgram();
    expect(doc.createElement).toHaveBeenCalledTimes(2);
    // 换页仍然发生（JSSDK 失败不挡同域换页）
    expect(loc.replace).toHaveBeenCalledTimes(1);
    expect(String(loc.replace.mock.calls[0][0])).toContain('/?v=me');

    // 再点一次还能重试
    const second = ensureJSSDK();
    expect(doc.createElement).toHaveBeenCalledTimes(3);
    expect(await second).toBe(false);
  });

  it('加载超时：resolve(false) 且下一次可重新加载', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { userAgent: MINI_UA });
    miniWindow();
    const { script, doc } = domStub();
    const first = ensureJSSDK();
    await vi.advanceTimersByTimeAsync(4600);
    expect(await first).toBe(false);
    expect(script.remove).toHaveBeenCalled();
    const second = ensureJSSDK();
    expect(doc.createElement).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4600);
    expect(await second).toBe(false);
  });

  it('onload 后 wx 晚挂上来：短轮询能等到', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { userAgent: MINI_UA });
    miniWindow();
    const { script } = domStub();
    const p = ensureJSSDK();
    script.onload?.();
    miniWindow({ wx: { miniProgram: { navigateBack: vi.fn(), postMessage: vi.fn() } } });
    await vi.advanceTimersByTimeAsync(150);
    expect(await p).toBe(true);
  });
});

describe('退出前同步落盘', () => {
  it('flushSave 清掉防抖定时器、立即写全 21 字段', () => {
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    patch({ visits: 7 });
    expect(store.has('anlewo:v1')).toBe(false);
    flushSave();
    expect(clear).toHaveBeenCalled();
    expect(calls.filter((c) => c === 'setItem')).toHaveLength(1);
    const raw = store.get('anlewo:v1');
    expect(raw).toBeTruthy();
    const obj = JSON.parse(raw as string) as Record<string, unknown>;
    expect(Object.keys(obj)).toHaveLength(21);
    expect(obj.v).toBe(1);
    expect(obj.visits).toBe(7);
  });
});
