// 画面不闪、清晰度与帧率的起落接得上（world/core/pace.ts 的纯数在 tests/pace.test.ts；这里看接进画面以后）：
//   换清晰度、换多重采样、容器变尺寸（地址栏收放、转屏）时，浏览器拿去合成的每一帧都不是空的；
//   三十帧那几级真的一秒三十帧；「声与画」里三档各到几倍；稳住的那一级记在本机，下回从那里起；触屏上不做磨砂；
//   显卡的画布被系统收走（显存吃紧）：要回来画得一样，往后少占一些，下回也是；从后台回来的不算；要不回来就说一声。
// 用法：node tests/play/smooth.mjs（网址默认 http://localhost:3801/，或 KS_URL=…）
import { launch, BASE } from './uikit.mjs';
import { Report } from './lib.mjs';

const R = new Report('画面不闪、调得稳');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const b = await launch();
async function phone(storage) {
  const ctx = await b.newContext({ viewport: { width: 393, height: 714 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA });
  if (storage) await ctx.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, storage);
  const page = await ctx.newPage(), logs = [];
  page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => logs.push(String(e.message).slice(0, 300)));
  await page.goto(BASE + '?auto&s=yard&t=10&season=spring&w=clear');
  await page.waitForFunction(() => window.__ready === true || !!document.querySelector('.fatal'), null, { timeout: 120000 });
  await page.waitForTimeout(1200);
  return { ctx, page, logs };
}
const { ctx, page, logs } = await phone();
const ev = (f, a) => page.evaluate(f, a);
const q = await ev(() => { const w = window.__ks.world; return { q: { ...w.quality }, dpr: w.pixelRatio, levels: w.pace.levels, i: w.pace.i, lit: window.__ks.q.mobile }; });
R.ok('手机进来就是高档、两倍、四倍多重采样', q.q.tier === 'high' && q.dpr === 2 && q.i === 0 && q.levels[0].msaa === 4, JSON.stringify({ ...q.q, dpr: q.dpr }));
R.ok('梯子：先六十帧、再三十帧', q.levels.some((l) => l.fps === 0) && q.levels.some((l) => l.fps === 30), q.levels.map((l) => `${l.dpr}×${l.msaa}${l.fps ? '@30' : ''}`).join(' '));

// —— 一帧也不空 ——
await ev(() => {
  const w = window.__ks.world, gl = w.renderer.getContext();
  w.pace.frame = () => null;                                  // 梯子先停着，下面一级级手动换
  window.__read = () => { const p = new Uint8Array(36); let sum = 0; gl.bindFramebuffer(gl.FRAMEBUFFER, null); for (let i = 0; i < 5; i++) { gl.readPixels(Math.floor(gl.drawingBufferWidth * (0.2 + 0.15 * i)), Math.floor(gl.drawingBufferHeight * 0.5), 3, 3, gl.RGBA, gl.UNSIGNED_BYTE, p); for (let j = 0; j < 36; j += 4) sum += p[j] + p[j + 1] + p[j + 2]; } return sum; };
  // 同一拍里排在世界后头：读到的就是这一拍要拿去合成的。这一拍没动笔（三十帧那几级隔一拍才画）浏览器照旧显示上一帧，不读；
  // 没动笔、画布却换了尺寸（就清空了），算空的
  window.__frames = [];
  let drew = false, sz = ''; const draw = w.render.bind(w); w.render = () => { drew = true; draw(); };
  const probe = () => { const now = `${w.canvas.width}x${w.canvas.height}`; if (drew) window.__frames.push(window.__read()); else if (sz && now !== sz) window.__frames.push(0); drew = false; sz = now; requestAnimationFrame(probe); };
  requestAnimationFrame(probe);
});
await page.waitForTimeout(300);
const steps = await ev(async () => {
  const w = window.__ks.world, out = [], sleep = (ms) => new Promise((f) => setTimeout(f, ms));
  window.__frames.length = 0;
  for (const i of [...w.pace.levels.keys(), 0]) { w.pace.i = i; w.take(w.pace.level); await sleep(260); out.push([w.pixelRatio, w.canvas.width, w.painter.samples, w.pace.level.msaa]); }
  return { out, blank: window.__frames.filter((x) => x === 0).length, n: window.__frames.length };
});
R.ok('一级级换过去（像素、多重采样），一帧也不空', steps.blank === 0 && steps.n > 60, `${steps.n} 帧里空 ${steps.blank}`);
R.ok('画布与多重采样真的换了', steps.out.every(([d, w, s, m]) => w === Math.floor(393 * d) && s === m), JSON.stringify(steps.out));
const size = await ev(async () => {
  const w = window.__ks.world, host = w.canvas.parentElement, ro = [], sleep = (ms) => new Promise((f) => setTimeout(f, ms));
  // 在世界的观察者之后读：容器一变尺寸，这一刻读到的就是这一帧要拿去合成的
  const o = new ResizeObserver(() => ro.push(window.__read())); o.observe(host); await sleep(150); ro.length = 0; window.__frames.length = 0;
  for (let i = 0; i < 8; i++) { host.style.height = i % 2 ? '' : 'calc(100% - 60px)'; host.style.bottom = i % 2 ? '' : 'auto'; await sleep(140); }
  host.style.height = ''; host.style.bottom = ''; await sleep(200); o.disconnect();
  return { ro: ro.length, blank: ro.filter((x) => x === 0).length + window.__frames.filter((x) => x === 0).length, css: [w.canvas.clientWidth, w.canvas.clientHeight], buf: [w.canvas.width, w.canvas.height], aspect: w.camera.aspect };
});
R.ok('容器变尺寸（地址栏收放、转屏）也不空', size.ro >= 8 && size.blank === 0, `变了 ${size.ro} 回，空 ${size.blank}`);
R.ok('量完尺寸对得上', size.buf[0] === Math.floor(size.css[0] * 2) && Math.abs(size.aspect - size.css[0] / size.css[1]) < 1e-3, JSON.stringify(size));

// —— 一秒几帧 ——
const rate = await ev(async () => {
  const w = window.__ks.world, sleep = (ms) => new Promise((f) => setTimeout(f, ms));
  let n = 0; const r = w.render.bind(w); w.render = () => { n++; r(); };
  const count = async (i) => { w.pace.i = i; w.take(w.pace.level); await sleep(500); n = 0; const t0 = performance.now(); await sleep(2000); return +((n * 1000) / (performance.now() - t0)).toFixed(1); };
  const low = w.pace.levels.findIndex((l) => l.fps === 30);
  const out = { full: await count(0), low: await count(low) };
  w.pace.i = 0; w.take(w.pace.level); w.render = r;
  return out;
});
R.ok('三十帧那几级真的是三十帧', rate.low > 26 && rate.low < 32, `一秒 ${rate.low} 帧（不锁的时候 ${rate.full}）`);

// —— 「声与画」 ——
await page.locator('[data-testid=key-menu]').tap();
await page.locator('[data-testid=key-sound]').tap();
await page.waitForSelector('[data-testid=quality-read]', { timeout: 5000 });
const pick = async (id) => { await page.locator(`[data-testid=quality-${id}]`).tap(); await page.waitForTimeout(400); return ev(() => ({ dpr: window.__ks.world.pixelRatio, fps: window.__ks.world.pace.level.fps, max: window.__ks.world.pace.levels[0].dpr })); };
const hi = await pick('high'), lo = await pick('low'), au = await pick('auto');
R.ok('清晰 2.5 倍、省电 1.5 倍三十帧、自动 2 倍，当场换', hi.dpr === 2.5 && lo.dpr === 1.5 && lo.fps === 30 && au.dpr === 2 && au.fps === 0, JSON.stringify({ hi, lo, au }));
await page.waitForTimeout(1300);
const read = await page.locator('[data-testid=quality-read]').textContent();
R.ok('写着此刻几倍、一秒几帧', /^此刻画到 2 倍，一秒约 \d+ 帧$/.test(read ?? ''), read);
const glass = await ev(() => [...document.querySelectorAll('*')].filter((e) => { const c = getComputedStyle(e); return (c.backdropFilter && c.backdropFilter !== 'none') || (c.webkitBackdropFilter && c.webkitBackdropFilter !== 'none'); }).length);
R.ok('触屏上一片磨砂也没有', glass === 0, `${glass} 处`);
R.ok('没有报错', logs.filter((l) => !/Failed to load|WebSocket/.test(l)).length === 0, logs.slice(0, 2).join(' | '));

// —— 稳住的那一级记下来，下回从那里起 ——
const key = await ev(() => { const p = window.__ks.world.pace, i = 2; p.settled?.(i, false); const o = JSON.parse(localStorage.getItem('anlewo:pace:v1') ?? 'null'); return { o, i }; });
R.ok('稳住了就记在本机', key.o?.i === 2 && typeof key.o.sig === 'string', JSON.stringify(key.o));
await ctx.close();
{
  const p2 = await phone({ 'anlewo:pace:v1': JSON.stringify(key.o) });
  const s = await p2.page.evaluate(() => ({ i: window.__ks.world.pace.i, dpr: window.__ks.world.pixelRatio, w: window.__ks.world.canvas.width, msaa: window.__ks.world.painter.samples, l: window.__ks.world.pace.levels[2] }));
  R.ok('下回从那一级起（像素、多重采样都是）', s.i === 2 && s.dpr === s.l.dpr && s.w === Math.floor(393 * s.l.dpr) && s.msaa === s.l.msaa, JSON.stringify(s));
  await p2.ctx.close();
  const p3 = await phone({ 'anlewo:pace:v1': JSON.stringify({ ...key.o, at: Date.now() - 6 * 864e5 }) });
  R.ok('过了五天不算数，还从最高处起', (await p3.page.evaluate(() => window.__ks.world.pace.i)) === 0);
  await p3.ctx.close();
}

// —— 显卡的画布被系统收走 ——
{
  const p = await phone(), e2 = (f, a) => p.page.evaluate(f, a);
  await e2(() => {
    const w = window.__ks.world, gl = w.renderer.getContext();
    window.__ext = gl.getExtension('WEBGL_lose_context');
    w.pace.frame = () => null;
    // 画面粗粗地取二十四格乘十六格的颜色（当场画一帧再读）
    window.__grid = () => { const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(4), out = []; w.render(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); for (let y = 0; y < 24; y++) for (let x = 0; x < 16; x++) { gl.readPixels(Math.floor(((x + 0.5) / 16) * W), Math.floor(((y + 0.5) / 24) * H), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); out.push(px[0], px[1], px[2]); } return out; };
  });
  const diff = (a, b) => a.reduce((t, v, i) => t + Math.abs(v - b[i]), 0) / a.length;
  const state = () => e2(() => { const w = window.__ks.world; return { lost: w.lost, dpr: w.pixelRatio, w: w.canvas.width, msaa: w.painter.samples, top: w.pace.levels[0], fps: w.pace.level.fps, roof: JSON.parse(localStorage.getItem('anlewo:pace:roof') ?? 'null') }; });
  const cut = async (gone = 700, back = 2500) => { await e2(() => window.__ext.loseContext()); await p.page.waitForTimeout(gone); const mid = await state(); await e2(() => window.__ext.restoreContext()); await p.page.waitForTimeout(back); return mid; };
  // 刚从后台回来就被收走的（手机上常有）：不是显存不够，照旧
  await e2(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.page.waitForTimeout(300);
  await e2(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  await cut();
  const s0 = await state();
  R.ok('刚从后台回来时被收走：要回来照旧，不降', !s0.lost && s0.dpr === 2 && s0.msaa === 4 && !s0.roof, JSON.stringify(s0));
  // 人正看着时被收走：画得一样，少占一些
  await p.page.waitForTimeout(3200);
  const a = await e2(() => window.__grid()), a2 = await e2(() => window.__grid());
  const mid = await cut();
  const c = await e2(() => window.__grid()), s1 = await state(), d0 = diff(a, a2), d1 = diff(a, c);
  R.ok('被收走了知道，要回来画得一样', mid.lost && !s1.lost && d1 < 6 && c.some((v) => v > 0 && v < 200), `前后差 ${d1.toFixed(2)}（隔一帧本来就差 ${d0.toFixed(2)}）`);
  R.ok('头一回减多重采样，像素不动，记在本机', s1.dpr === 2 && s1.msaa === 2 && s1.top.msaa === 2 && s1.roof?.dpr === 2 && s1.roof?.msaa === 2, JSON.stringify(s1));
  await e2(() => { window.__ks.world.pace.frame = () => null; });
  await cut();
  const s2 = await state();
  R.ok('再一回减像素，往后也不画到它上头去', s2.dpr === 1.76 && s2.top.dpr === 1.76 && s2.w === Math.floor(393 * 1.76) && s2.roof?.dpr === 1.76, JSON.stringify(s2));
  // 在三十帧里被收走：还在三十帧，也少占一些
  await e2(() => { const w = window.__ks.world; w.pace.frame = () => null; w.pace.i = w.pace.levels.findIndex((l) => l.fps === 30); w.take(w.pace.level); });
  await p.page.waitForTimeout(400);
  const t0 = await state();
  await cut();
  const t1 = await state();
  R.ok('在三十帧里被收走：还是三十帧，像素更少', t0.fps === 30 && t1.fps === 30 && t1.dpr < t0.dpr, JSON.stringify([t0.dpr, t1.dpr, t1.fps]));
  // 好一阵要不回来：说一声怎么办；要回来了就不再说
  await e2(() => window.__ext.loseContext());
  await p.page.waitForFunction(() => /画面断了/.test(document.querySelector('[data-testid=notes]')?.textContent ?? ''), null, { timeout: 9000 }).catch(() => 0);
  const told = await e2(() => document.querySelector('[data-testid=notes]')?.textContent ?? '');
  await e2(() => window.__ext.restoreContext());
  R.ok('好一阵要不回来，屏上说一声怎么办', /画面断了/.test(told), told);
  await p.page.waitForTimeout(800);
  const roof = await e2(() => localStorage.getItem('anlewo:pace:roof'));
  R.ok('没有报错', p.logs.filter((l) => !/Failed to load|WebSocket/.test(l)).length === 0, p.logs.slice(0, 2).join(' | '));
  await p.ctx.close();
  const n = await phone({ 'anlewo:pace:roof': roof }), up = JSON.parse(roof);
  const n0 = await n.page.evaluate(() => ({ dpr: window.__ks.world.pixelRatio, top: window.__ks.world.pace.levels[0] }));
  R.ok('下回进来就在压下来的上限里', n0.dpr === up.dpr && n0.top.msaa === up.msaa && n0.dpr < 1.76, JSON.stringify({ n0, up }));
  await n.page.locator('[data-testid=key-menu]').tap();
  await n.page.locator('[data-testid=key-sound]').tap();
  await n.page.locator('[data-testid=quality-high]').tap(); await n.page.waitForTimeout(500);
  const n1 = await n.page.evaluate(() => ({ dpr: window.__ks.world.pixelRatio, roof: localStorage.getItem('anlewo:pace:roof') }));
  R.ok('自己在「声与画」里选了「清晰」，上限就放开', n1.dpr === 2.5 && n1.roof === null, JSON.stringify(n1));
  await n.ctx.close();
}
process.exitCode = R.done();
await b.close();
