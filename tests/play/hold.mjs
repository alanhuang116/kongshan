// 按住的大键在触屏上（真的 touch 事件，不是直接发指令）：扬场三种玩法都扬得完——
//   点一下铲、再点一下扬；按住铲、松手扬；按着等风时手指被系统掐断（touchCancel）也不会把那一锨白扬出去。
//   另看：手指一碰大键、摇杆、画面，系统自己的手势都拦下了（touchstart 的 preventDefault），点按、走路照常。
// 用法：node tests/play/hold.mjs（网址默认 http://localhost:3801/，或 KS_URL=…；截图在 shots/flow/hold/）
import { launch, open, shot, SIZES } from './uikit.mjs';
import { Report } from './lib.mjs';

const R = new Report('按住的大键（触屏）');
const b = await launch();
const { page, ctx, logs } = await open(b, '?auto&s=village&t=10&season=autumn&w=clear&flow=0', { ...SIZES.iphone }, { wait: 1500 });
const cdp = await ctx.newCDPSession(page);
const ev = (f, a) => page.evaluate(f, a);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1 }] });
const at = async (sel) => ev((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, sel);
const st = () => ev(() => ({ ...window.__ks.act?.state, id: window.__ks.act?.id, heap: window.__F.st.floor.heap }));
const enter = async (heap) => {
  await ev((h) => { const k = window.__ks; if (k.act) k.exitAct(); window.__F.st.floor.heap = h; window.__F.yardChanged(); k.enterAct('farm:winnow', true); }, heap);
  await page.waitForSelector('[data-testid=act-hold]', { timeout: 8000 });
  await page.waitForTimeout(1800);
};
await ev(async () => { const m = await import('/src/world/farm/index.ts'); window.__F = m.farmOf(window.__ks); });
const inZone = (m) => m && m.v > 0.46 && m.v < 0.76;
/** 等到条件成立（毫秒） */
const until = async (f, ms = 9000, step = 25) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await st(); if (f(s)) return s; await page.waitForTimeout(step); } return null; };

// —— 一、点一下铲、再点一下扬（每一下只碰九十毫秒） ——
{
  await enter(6);
  const [x, y] = await at('[data-testid=act-hold]');
  const tap = async () => { await touch('touchStart', x, y); await page.waitForTimeout(90); await touch('touchEnd'); };
  let s0 = await st();
  R.ok('开头写着怎么做、还剩几锨', /再按一下/.test(s0.hint ?? '') && /还剩六锨/.test(s0.hint ?? ''), s0.hint);
  R.ok('大键上写的是「铲」', s0.hold?.label === '铲', s0.hold?.label);
  await shot(page, 'winnow-idle', 'hold');
  let n = 0, waited = 0, good = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    const s = await st();
    if (s.done || s.id !== 'farm:winnow') break;
    await tap();
    const r = await until((q) => q.hold?.label === '扬', 3000);
    if (!r) { R.ok('点一下就铲得起来', false, JSON.stringify(s).slice(0, 200)); break; }
    if (n === 0) { R.ok('点一下（九十毫秒）就铲得起来，大键换成「扬」', true); await shot(page, 'winnow-ready', 'hold'); }
    const t1 = Date.now();
    const z = await until((q) => inZone(q.meter), 9000);
    waited = Math.max(waited, Date.now() - t1);
    if (!z) break;
    const before = z.heap;
    await tap();
    const a = await until((q) => q.hold?.label === '铲' || q.done, 3000);
    n++;
    if (a && a.heap === before - 1 && /好风/.test(a.hint ?? '')) good++; else if (a?.done) good++;
    if (n === 2) await shot(page, 'winnow-mid', 'hold');
    await page.waitForTimeout(250);
  }
  const s = await st();
  R.ok('点、点着扬完了六锨，指针在朱色里点的都算好风', s.done === true && s.heap === 0 && good >= 5, `扬了 ${n} 锨，好风 ${good}，等风最久 ${waited} 毫秒`);
  R.ok('风不会老是等不来（最多等五秒多）', waited < 5600, `${waited} 毫秒`);
  await shot(page, 'winnow-done', 'hold');
}
// —— 二、按住铲、松手扬 ——
{
  await enter(5);
  const [x, y] = await at('[data-testid=act-hold]');
  let n = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    const s = await st();
    if (s.done || s.id !== 'farm:winnow') break;
    await touch('touchStart', x, y);
    await until((q) => q.hold?.label === '扬', 3000);
    await until((q) => inZone(q.meter), 9000);
    await touch('touchEnd');
    await until((q) => q.hold?.label === '铲' || q.done, 3000);
    n++;
    await page.waitForTimeout(250);
  }
  const s = await st();
  R.ok('按住、松手也扬得完', s.done === true && s.heap === 0, `扬了 ${n} 回`);
}
// —— 三、按着等风时手指被系统掐断 ——
{
  await enter(4);
  const [x, y] = await at('[data-testid=act-hold]');
  await touch('touchStart', x, y);
  await until((q) => q.hold?.label === '扬', 3000);
  const h0 = (await st()).heap;
  await touch('touchCancel');
  await page.waitForTimeout(900);
  const s = await st();
  R.ok('手指被掐断：没有白扬，锨还端着', s.heap === h0 && s.hold?.label === '扬', `heap ${h0}→${s.heap}，键上「${s.hold?.label}」`);
  await until((q) => inZone(q.meter), 9000);
  await touch('touchStart', x, y); await page.waitForTimeout(80); await touch('touchEnd');
  const a = await until((q) => q.hold?.label === '铲', 3000);
  R.ok('再点一下就扬出去', !!a && a.heap === h0 - 1, `heap ${a?.heap}`);
  // 画面上点也算按一下
  const h1 = (await st()).heap;
  await page.touchscreen.tap(190, 250);
  R.ok('点画面也铲得起来', !!(await until((q) => q.hold?.label === '扬', 3000)));
  await until((q) => inZone(q.meter), 9000);
  await page.touchscreen.tap(190, 250);
  const c = await until((q) => q.hold?.label === '铲', 3000);
  R.ok('点画面也扬得出去', !!c && c.heap === h1 - 1, `heap ${h1}→${c?.heap}`);
  await ev(() => window.__ks.exitAct());
  await page.waitForTimeout(1200);
}
// —— 四、系统的手势拦下了；走路、点按照常 ——
{
  const r = await ev(() => {
    const seen = {};
    for (const [n, sel] of [['摇杆', '.stick'], ['画面', '.ks-canvas']]) {
      const el = document.querySelector(sel);
      const e = new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [new Touch({ identifier: 9, target: el, clientX: 50, clientY: 50 })] });
      el.dispatchEvent(e); seen[n] = e.defaultPrevented;
    }
    return seen;
  });
  R.ok('手指碰到摇杆、画面，系统自己的手势都拦下', r['摇杆'] && r['画面'], JSON.stringify(r));
  const p0 = await ev(() => window.__ks.player.pos.toArray());
  const [sx, sy] = await at('.stick');
  await touch('touchStart', sx, sy); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx, y: sy - 45, id: 1 }] });
  await page.waitForTimeout(1600);
  await touch('touchEnd');
  const p1 = await ev(() => window.__ks.player.pos.toArray());
  R.ok('摇杆照样推得动', Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 0.8, `走了 ${Math.hypot(p1[0] - p0[0], p1[2] - p0[2]).toFixed(2)} 米`);
  await page.waitForTimeout(600);
  await page.locator('[data-testid=run-key]').tap();
  R.ok('「疾」照样点得亮', await ev(() => window.__ks.runLock === true));
  await page.locator('[data-testid=key-menu]').tap();
  R.ok('「册」照样打得开', await ev(() => !!document.querySelector('.slip')));
}
R.ok('没有报错', logs.filter((l) => !/没能备好|Failed to load|    at |声音没能打开|WebSocket/.test(l)).length === 0, logs.slice(0, 3).join(' | '));
process.exitCode = R.done();
await ctx.close(); await b.close();
