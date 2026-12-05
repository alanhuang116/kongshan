/**
 * 「归」的浏览器冒烟：普通 H5 无感、小程序 UA 出现入口、确认弹层逐帧居中、
 * 三种取消、确认后先落盘再 navigateBack，退不动时同域换页回 liuyao H5（默认 /?v=me）。
 * 用法：KS_URL=http://localhost:3800/ node tests/play/exit.mjs（需先起 dev）
 */
import { mkdirSync } from 'node:fs';
import { launch } from './lib.mjs';

const BASE = process.env.KS_URL ?? 'http://localhost:3800/';
const MINI_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) miniProgram MicroMessenger/8.0.40';
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36';
const PAGE_URL = BASE + '?' + new URLSearchParams({ auto: '1', t: 'day', w: 'clear', season: 'spring', q: 'mid' }).toString();
const SHOTS = 'E:/yiwen/output/kongshan-exit';
mkdirSync(SHOTS, { recursive: true });
let bad = 0;
const ok = (name, pass, note = '') => { console.log(`${pass ? '  ✓' : '  ✗'} ${name}${note ? '  ' + note : ''}`); if (!pass) bad++; };

const injectWx = () => {
  window.__exitCalls = [];
  const record = (c) => {
    window.__exitCalls.push(c);
    try { sessionStorage.setItem('__exitCalls', JSON.stringify(window.__exitCalls)); } catch { /* 无妨 */ }
  };
  window.wx = {
    miniProgram: {
      postMessage(o) { record(['postMessage', o.data]); },
      // 真机同域换页进来时页面栈只有一层：navigateBack 会失败，接着由 H5 换页
      navigateBack(o) { record(['navigateBack', { delta: o.delta }]); o.fail?.(new Error('no stack')); },
    },
  };
};

async function open(browser, ua, init, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 820 }, deviceScaleFactor: 1, hasTouch: true, userAgent: ua });
  if (opts.route) await ctx.route('https://res.wx.qq.com/**', opts.route);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const cdn = [], errors = [], logs = [];
  page.on('request', (r) => { if (r.url().includes('res.wx.qq.com')) cdn.push(r.url()); });
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { logs.push(`${m.type()}:${m.text()}`); });
  await page.goto(PAGE_URL, { waitUntil: 'load', referer: opts.referer });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(400);
  return { ctx, page, cdn, errors, logs };
}

const isMe = (u) => u.pathname === '/' && u.searchParams.get('v') === 'me';
const isJournal = (u) => u.pathname === '/' && u.searchParams.get('v') === 'journal';
const storedCalls = (page) => page.evaluate(() => { try { return JSON.parse(sessionStorage.getItem('__exitCalls') || '[]'); } catch { return []; } });

const browser = await launch();
try {
  // —— 普通浏览器：无「归」、无 JSSDK 请求 ——
  {
    console.log('\n[浏览器] 菜单与网络');
    const { ctx, page, cdn, errors } = await open(browser, BROWSER_UA);
    await page.click('[data-testid="key-menu"]');
    await page.waitForSelector('.menu');
    ok('普通浏览器无「归」条目', await page.locator('[data-testid="key-exit"]').count() === 0);
    ok('无 res.wx.qq.com 请求', cdn.length === 0, cdn.join(' | '));
    ok('无 JS 报错', errors.length === 0, errors.join(' | '));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/10-browser-menu.png` });
    await ctx.close();
  }

  // —— 小程序 UA + 注入通道：入口 / 弹层逐帧居中 / 取消 / 退不动时同域换页到 /?v=me ——
  {
    console.log('\n[小程序 web-view] 归去全流程');
    const { ctx, page, cdn, errors } = await open(browser, MINI_UA, injectWx);
    await page.click('[data-testid="key-menu"]');
    await page.waitForSelector('[data-testid="key-exit"]');
    const exit = page.locator('[data-testid="key-exit"]');
    ok('「归」挂在册页里', (await exit.innerText()).trim() === '归' && await page.locator('.exit-sep').count() === 1);
    ok('注入通道后无需加载 JSSDK', cdn.length === 0, cdn.join(' | '));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/10-mini-menu.png` });

    // Bug1 回归：动画期间（0/150/300ms）与动画后（600ms）逐帧断言卡片居中、不裁切
    const card = () => page.evaluate(() => {
      const el = document.querySelector('.exit-card');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { l: +r.left.toFixed(1), r: +r.right.toFixed(1), cx: +((r.left + r.right) / 2).toFixed(1), vw: innerWidth };
    });
    for (const ms of [0, 150, 300, 600]) {
      await exit.click();
      await page.waitForSelector('[data-testid="exit-cancel"]');
      if (ms) await page.waitForTimeout(ms);
      const f = await card();
      ok(`弹层 ${ms}ms 居中且不裁切`, !!f && Math.abs(f.cx - f.vw / 2) <= 1 && f.l >= 0 && f.r <= f.vw,
        f ? `中心 ${f.cx}/${f.vw / 2}，左沿 ${f.l}` : '未取到卡片');
      await page.screenshot({ path: `${SHOTS}/10-exit-card-${ms}ms.png` });
      await page.click('[data-testid="exit-cancel"]');
    }

    await exit.click();
    await page.waitForSelector('[data-testid="exit-cancel"]');
    const title = (await page.locator('#exit-title').innerText()).trim();
    const desc = (await page.locator('#exit-desc').innerText()).trim();
    const cancelText = (await page.locator('[data-testid="exit-cancel"]').innerText()).trim();
    const confirmText = (await page.locator('[data-testid="exit-confirm"]').innerText()).trim();
    ok('文案逐字一致', title === '欲归去？' && desc === '此间进度已存，来日可再续游。' && cancelText === '且住' && confirmText === '归去', `${title} / ${desc} / ${cancelText} / ${confirmText}`);
    const sizes = await page.evaluate(() => [...document.querySelectorAll('.exit-btn')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
    ok('两枚按钮点区 ≥44px', sizes.every(([w, h]) => w >= 44 && h >= 44), JSON.stringify(sizes));
    const focused = await page.evaluate(() => document.activeElement?.dataset?.testid ?? '');
    ok('焦点默认落「且住」', focused === 'exit-cancel', focused);

    await page.click('[data-testid="exit-cancel"]');
    ok('「且住」只关弹层、不退出', await page.locator('[data-testid="exit-mask"]').count() === 0 && await page.evaluate(() => window.__exitCalls.length === 0) && await page.locator('.menu').count() === 1);

    await exit.click();
    await page.keyboard.press('Escape');
    ok('Esc 只关弹层、册页还在', await page.locator('[data-testid="exit-mask"]').count() === 0 && await page.locator('.menu').count() === 1);

    await exit.click();
    await page.mouse.click(8, 8);
    ok('点遮罩关闭，无副作用', await page.locator('[data-testid="exit-mask"]').count() === 0 && await page.evaluate(() => window.__exitCalls.length === 0));

    await exit.click();
    await page.click('[data-testid="exit-confirm"]');
    // navigateBack 立刻 fail → 同域换页回 /?v=me（页面会真的导航，先把调用记在 sessionStorage 里）
    await page.waitForURL(isMe, { timeout: 8000 });
    const calls = await storedCalls(page);
    const fields = await page.evaluate(() => { const raw = localStorage.getItem('anlewo:v1'); return raw ? Object.keys(JSON.parse(raw)).length : 0; });
    ok('先落盘再发意图、再 navigateBack', calls.map((c) => c[0]).join('→') === 'postMessage→navigateBack', calls.map((c) => c[0]).join('→'));
    ok('退不动时同域换页到 /?v=me', isMe(new URL(page.url())), page.url());
    ok('没有 reLaunch', !calls.some((c) => c[0] === 'reLaunch'));
    ok('存档 21 字段完整', fields === 21, `字段数 ${fields}`);
    const intent = calls.find((c) => c[0] === 'postMessage')?.[1];
    ok('协议字段正确', intent?.action === 'anlewo:exit' && intent?.v === 1 && intent?.from === 'anlewo' && intent?.origin === new URL(BASE).origin);
    ok('无 JS 报错', errors.length === 0 && cdn.length === 0, [...errors, ...cdn].join(' | '));
    await ctx.close();
  }

  // —— referrer 是同源 /?v=journal：退出应回那一页，而不是默认「我的」 ——
  {
    console.log('\n[小程序 web-view] 来源页 /?v=journal');
    const { ctx, page } = await open(browser, MINI_UA, injectWx, { referer: BASE + '?v=journal' });
    await page.click('[data-testid="key-menu"]');
    await page.waitForSelector('[data-testid="key-exit"]');
    await page.click('[data-testid="key-exit"]');
    await page.waitForSelector('[data-testid="exit-confirm"]');
    await page.click('[data-testid="exit-confirm"]');
    await page.waitForURL(isJournal, { timeout: 8000 });
    ok('referrer 同源根路径时回原页 /?v=journal', isJournal(new URL(page.url())), page.url());
    await ctx.close();
  }

  // —— 小程序 UA 但容器未注入 wx 且 CDN 被拦：预加载仍发生，点归去照样同域换页 ——
  {
    console.log('\n[小程序 web-view] 通道未注入');
    const { ctx, page, cdn, errors, logs } = await open(browser, MINI_UA, undefined, { route: (route) => route.abort() });
    ok('页面初始化即预加载 JSSDK（不必点退出）', cdn.length >= 1, cdn.join(' | '));
    await page.click('[data-testid="key-menu"]');
    await page.waitForSelector('[data-testid="key-exit"]');
    await page.click('[data-testid="key-exit"]');
    await page.waitForSelector('[data-testid="exit-confirm"]');
    await page.click('[data-testid="exit-confirm"]');
    await page.waitForURL(isMe, { timeout: 8000 });
    ok('通道不可用也照样换页到 /?v=me', isMe(new URL(page.url())), page.url());
    ok('换页原因写进日志', logs.some((t) => t.includes('退出改走同域换页')), logs.slice(-2).join(' | '));
    ok('无 JS 运行错误', errors.length === 0, errors.join(' | '));
    await page.screenshot({ path: `${SHOTS}/10-no-bridge-home.png` });
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(`\n${bad === 0 ? '全部通过' : bad + ' 项未过'}`);
process.exit(bad === 0 ? 0 : 1);
