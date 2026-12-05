/**
 * 「归」的浏览器冒烟：普通 H5 无感、小程序 UA 出现入口、二次确认三种取消、确认后先落盘再退出。
 * 用法：KS_URL=http://localhost:3800/ node tests/play/exit.mjs（需先起 dev）
 */
import { mkdirSync } from 'node:fs';
import { launch } from './lib.mjs';

const BASE = process.env.KS_URL ?? 'http://localhost:3800/';
const MINI_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) miniProgram MicroMessenger/8.0.40';
const PAGE_URL = BASE + '?' + new URLSearchParams({ auto: '1', t: 'day', w: 'clear', season: 'spring', q: 'mid' }).toString();
const SHOTS = 'E:/yiwen/output/kongshan-exit';
mkdirSync(SHOTS, { recursive: true });
let bad = 0;
const ok = (name, pass, note = '') => { console.log(`${pass ? '  ✓' : '  ✗'} ${name}${note ? '  ' + note : ''}`); if (!pass) bad++; };

const injectWx = () => {
  window.__exitCalls = [];
  window.wx = {
    miniProgram: {
      postMessage(o) { window.__exitCalls.push(['postMessage', o.data]); },
      navigateBack(o) { window.__exitCalls.push(['navigateBack', o]); },
      reLaunch(o) { window.__exitCalls.push(['reLaunch', o]); },
    },
  };
};

async function open(browser, ua, init) {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 820 }, deviceScaleFactor: 1, hasTouch: true, userAgent: ua });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const cdn = [], errors = [];
  page.on('request', (r) => { if (r.url().includes('res.wx.qq.com')) cdn.push(r.url()); });
  page.on('pageerror', (e) => errors.push(String(e.message)));
  await page.goto(PAGE_URL, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(400);
  return { ctx, page, cdn, errors };
}

const browser = await launch();
try {
  // —— 普通浏览器：无「归」、无 JSSDK 请求 ——
  {
    console.log('\n[浏览器] 菜单与网络');
    const { ctx, page, cdn, errors } = await open(browser, 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36');
    await page.click('[data-testid="key-menu"]');
    await page.waitForSelector('.menu');
    ok('普通浏览器无「归」条目', await page.locator('[data-testid="key-exit"]').count() === 0);
    ok('无 res.wx.qq.com 请求', cdn.length === 0, cdn.join(' | '));
    ok('无 JS 报错', errors.length === 0, errors.join(' | '));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/07-browser-menu.png` });
    await ctx.close();
  }

  // —— 小程序 UA：入口 / 弹层 / 取消 / 退出落盘 ——
  {
    console.log('\n[小程序 web-view] 归去全流程');
    const { ctx, page, cdn, errors } = await open(browser, MINI_UA, injectWx);
    await page.click('[data-testid="key-menu"]');
    await page.waitForSelector('[data-testid="key-exit"]');
    const exit = page.locator('[data-testid="key-exit"]');
    ok('「归」挂在册页里', (await exit.innerText()).trim() === '归' && await page.locator('.exit-sep').count() === 1);
    ok('注入通道后仍无 JSSDK 请求', cdn.length === 0, cdn.join(' | '));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/07-mini-menu.png` });

    await exit.click();
    await page.waitForSelector('[data-testid="exit-cancel"]');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/07-exit-confirm.png` });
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
    await page.waitForFunction(() => window.__exitCalls.some((c) => c[0] === 'navigateBack'));
    const state = await page.evaluate(() => {
      const raw = localStorage.getItem('anlewo:v1');
      return { calls: window.__exitCalls.map((c) => c[0]), intent: window.__exitCalls.find((c) => c[0] === 'postMessage')?.[1], nav: window.__exitCalls.find((c) => c[0] === 'navigateBack')?.[1], fields: raw ? Object.keys(JSON.parse(raw)).length : 0 };
    });
    ok('先落盘再发意图、最后后退', state.calls.join('→') === 'postMessage→navigateBack', state.calls.join('→'));
    ok('存档 21 字段完整', state.fields === 21, `字段数 ${state.fields}`);
    ok('协议字段正确', state.intent?.action === 'anlewo:exit' && state.intent?.v === 1 && state.intent?.from === 'anlewo' && state.intent?.origin === new URL(BASE).origin);
    ok('navigateBack delta=1', state.nav?.delta === 1);
    const afterFail = await page.evaluate(() => {
      const nav = window.__exitCalls.find((c) => c[0] === 'navigateBack')[1];
      nav.fail(new Error('stack=1'));
      return window.__exitCalls.map((c) => c[0]);
    });
    ok('fail 兜底 reLaunch 书斋', afterFail.join('→') === 'postMessage→navigateBack→reLaunch', afterFail.join('→'));
    ok('无 JS 报错', errors.length === 0 && cdn.length === 0, [...errors, ...cdn].join(' | '));
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(`\n${bad === 0 ? '全部通过' : bad + ' 项未过'}`);
process.exit(bad === 0 ? 0 : 1);
