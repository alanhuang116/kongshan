import { describe, expect, it, vi } from 'vitest';
import {
  SSO_COOKIE,
  clearSsoCookie,
  loginPassword,
  logoutSso,
  mintSso,
  readCookie,
  renewSso,
  ssoCookie,
  userinfo,
} from '../server/sync/identity.mjs';

const base = {
  identityIssuer: 'https://identity.example',
  identityClientId: 'anlewo',
  identityClientSecret: 'secret',
  ssoCookieDomain: '',
  ssoCookieSecure: false,
};

describe('SSO cookie', () => {
  it('正式配父域时带 Domain/Secure，本地不带', () => {
    const flat = ssoCookie(base, 'ticket', 60);
    expect(flat).toContain(`${SSO_COOKIE}=ticket`);
    expect(flat).toContain('HttpOnly');
    expect(flat).toContain('SameSite=Lax');
    expect(flat).toContain('Max-Age=60');
    expect(flat).not.toContain('Domain=');
    expect(flat).not.toContain('Secure');

    const shared = ssoCookie({ ...base, ssoCookieDomain: '.iwenxuai.com', ssoCookieSecure: true }, 'ticket', 60);
    expect(shared).toContain('Domain=.iwenxuai.com');
    expect(shared).toContain('Secure');
    // 配了父域就是要给别的站点读（TapTap H5 等），跨站请求只认 SameSite=None
    expect(shared).toContain('SameSite=None');
  });

  it('清除用 Max-Age=0 且保留同一个 Domain', () => {
    const gone = clearSsoCookie({ ...base, ssoCookieDomain: '.iwenxuai.com', ssoCookieSecure: true });
    expect(gone).toContain(`${SSO_COOKIE}=;`);
    expect(gone).toContain('Max-Age=0');
    expect(gone).toContain('Domain=.iwenxuai.com');
  });

  it('能从那串 Cookie 头里取出票据', () => {
    expect(readCookie('a=1; yiwen_sso=abc.def; b=2', SSO_COOKIE)).toBe('abc.def');
    expect(readCookie('a=1', SSO_COOKIE)).toBeNull();
    expect(readCookie(undefined, SSO_COOKIE)).toBeNull();
  });
});

describe('identity 调用', () => {
  it('登录用 Basic 客户端认证，不把密码放查询串', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ access_token: 'a', user: { user_id: 'u' } }), { status: 200 }));
    const out = await loginPassword(base, 'me@example.com', 'abcd1234', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(out.ok).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe('https://identity.example/login');
    expect(init.method).toBe('POST');
    expect(String((init.headers as Record<string, string>).authorization)).toMatch(/^Basic /);
    // 密码走 JSON 体、不进查询串（也就不会进访问日志）
    expect(String(url)).not.toContain('abcd1234');
    expect(String(url)).not.toContain('password');
    expect(JSON.parse(String(init.body))).toMatchObject({ email: 'me@example.com', password: 'abcd1234' });
  });

  it('mintSso 只认带 token 与 expires_in 的响应', async () => {
    const good = vi.fn(async () => new Response(JSON.stringify({ token: 'sso', expires_in: 2592000 }), { status: 200 }));
    const ok = await mintSso(base, 'access', { fetchImpl: good as unknown as typeof fetch });
    expect(ok).toEqual({ ok: true, status: 200, token: 'sso', expiresIn: 2592000 });

    const bad = vi.fn(async () => new Response(JSON.stringify({ token: '' }), { status: 200 }));
    const out = await mintSso(base, 'access', { fetchImpl: bad as unknown as typeof fetch });
    expect(out.ok).toBe(false);
  });

  it('renewSso 只认带 token 与 expires_in 的续票响应', async () => {
    const good = vi.fn(async () => new Response(JSON.stringify({ token: 'fresh', expires_in: 86400 }), { status: 200 }));
    const ok = await renewSso(base, 'old', { fetchImpl: good as unknown as typeof fetch });
    expect(ok).toEqual({ ok: true, status: 200, token: 'fresh', expiresIn: 86400 });
    expect(String((good.mock.calls[0] as unknown as [URL])[0])).toBe('https://identity.example/sso/renew');

    const bad = vi.fn(async () => new Response(JSON.stringify({ token: '' }), { status: 200 }));
    const out = await renewSso(base, 'old', { fetchImpl: bad as unknown as typeof fetch });
    expect(out.ok).toBe(false);
  });

  it('logoutSso 把票据交给 identity 做全局登出', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    const out = await logoutSso(base, 'ticket', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(out.ok).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe('https://identity.example/sso/logout');
    expect(JSON.parse(String(init.body))).toEqual({ sso: 'ticket' });
  });

  it('userinfo 401 折成 invalid_token，不抛', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_token' }), { status: 401 }));
    const out = await userinfo(base, 'stale', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(out.ok).toBe(false);
  });

  it('按 identity 实际字段 user_id 认人', async () => {
    const uid = '11111111-1111-4111-8111-111111111111';
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ user: { user_id: uid, name: '验收', email: 'a@b.c' } }), { status: 200 }));
    const out = await userinfo(base, 'ticket', { fetchImpl: fetchImpl as unknown as typeof fetch });
    if (!out.ok) throw new Error('expected ok');
    expect(out.user.id).toBe(uid);
  });

  it('网络不通也只回一句话', async () => {
    const fetchImpl = vi.fn(async () => { throw new Error('offline'); });
    const out = await userinfo(base, 'x', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(out.ok).toBe(false);
    expect((out as { code?: string }).code).toBe('network');
  });
});
