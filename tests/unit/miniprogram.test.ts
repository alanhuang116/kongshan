/**
 * 「归去」通道的契约守卫：环境显隐、协议字段、flush→navigateBack 的顺序，以及存档 21 字段不被动过。
 * 浏览器默认环境里 isInMiniProgram() 必须恒 false，否则普通 H5 会显出一个点不动的「归」。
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

import { EXIT_FALLBACK_URL, ensureJSSDK, exitToMiniProgram, getWx, isInMiniProgram } from '../../src/app/miniprogram';
import { flushSave, patch } from '../../src/app/store';

const MINI_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) miniProgram MicroMessenger/8.0.40';

beforeEach(() => {
  calls.length = 0;
  store.clear();
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36' });
  vi.stubGlobal('window', {});
  vi.stubGlobal('location', { origin: 'https://anlewo.test' });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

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

describe('通道探测', () => {
  it('优先复用注入的 wx.miniProgram，不建 script', () => {
    const bridge = { navigateBack: vi.fn(), reLaunch: vi.fn(), postMessage: vi.fn() };
    vi.stubGlobal('navigator', { userAgent: MINI_UA });
    vi.stubGlobal('window', { wx: { miniProgram: bridge } });
    expect(getWx()).toBe(bridge);
    void expect(ensureJSSDK()).resolves.toBe(true);
  });
  it('普通浏览器不加载 JSSDK、不发请求', async () => {
    const create = vi.fn();
    vi.stubGlobal('document', { createElement: create, head: { appendChild: vi.fn() }, getElementById: () => null });
    expect(await ensureJSSDK()).toBe(false);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('归去编排', () => {
  const bridge = () => {
    const api = {
      navigateBack: vi.fn(() => { calls.push('navigateBack'); }),
      reLaunch: vi.fn(),
      postMessage: vi.fn(() => { calls.push('postMessage'); }),
    };
    vi.stubGlobal('navigator', { userAgent: MINI_UA });
    vi.stubGlobal('window', { wx: { miniProgram: api } });
    return api;
  };
  it('先 flushProgress、再登记、最后 navigateBack；fail 兜底回书斋', async () => {
    const api = bridge();
    await exitToMiniProgram();
    expect(calls[0]).toBe('flushProgress');
    expect(calls.indexOf('flushProgress')).toBeLessThan(calls.indexOf('navigateBack'));
    type IntentShape = { action: string; v: number; from: string; origin: string; ts: number; nonce: string };
    const posts = api.postMessage.mock.calls as unknown as Array<[{ data: IntentShape }]>;
    const navs = api.navigateBack.mock.calls as unknown as Array<[{ delta?: number; fail?: (e: unknown) => void }]>;
    expect(api.postMessage).toHaveBeenCalledTimes(1);
    const intent = posts[0][0].data;
    expect(intent.action).toBe('anlewo:exit');
    expect(intent.v).toBe(1);
    expect(intent.from).toBe('anlewo');
    expect(intent.origin).toBe('https://anlewo.test');
    expect(intent.ts).toBeGreaterThan(Date.now() - 60000);
    expect(intent.nonce).toMatch(/^\d{13}-[0-9a-z]{8,12}$/);
    expect(intent.nonce.length).toBeGreaterThanOrEqual(8);
    expect(intent.nonce.length).toBeLessThanOrEqual(64);
    expect(api.navigateBack).toHaveBeenCalledTimes(1);
    expect(navs[0][0].delta).toBe(1);
    navs[0][0].fail?.(new Error('stack=1'));
    expect(api.reLaunch).toHaveBeenCalledWith({ url: EXIT_FALLBACK_URL });
    expect(EXIT_FALLBACK_URL).toBe('/pages/shu/index?stay=1');
  });
  it('登记失败不挡退出', async () => {
    const api = bridge();
    api.postMessage.mockImplementation(() => { throw new Error('no bridge'); });
    await exitToMiniProgram();
    expect(api.navigateBack).toHaveBeenCalledTimes(1);
  });
  it('非小程序环境什么都不做', async () => {
    const api = { navigateBack: vi.fn(), reLaunch: vi.fn(), postMessage: vi.fn() };
    vi.stubGlobal('window', { wx: { miniProgram: api } });
    await exitToMiniProgram();
    expect(calls).toEqual(['flushProgress']);
    expect(api.navigateBack).not.toHaveBeenCalled();
    expect(api.postMessage).not.toHaveBeenCalled();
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
