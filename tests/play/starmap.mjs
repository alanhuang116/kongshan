// 星图（册子里那一页，sheets/StarSheet.tsx、starchart.ts；取景的纯数在 tests/starview.test.ts）：
//   各种屏：图占得够大、字不小于十二个像素、名字谁也不压谁、不写到键与小卡底下；「全图」整张都在；键够大，一样也不出界；
//   手机（真的触摸）：两指开合放大（当中那颗星不跑）、拖动、拧着转、双击、点星、点名字、「凑近看」不被小卡挡着、整页不跟着放大；
//   电脑：滚轮以鼠标那一点为准放大、拖动、按住 Shift 转、＋ － 0 与方向键；
//   转屏：放大着的，当中那一点不动；「此刻」「全图」重新铺。歇着时不重画；放慢四倍时拖动也跟手；开着时后面的画少画几帧，收了照旧；昼夜换色。
// 用法：node tests/play/starmap.mjs [--shots]（网址默认 http://localhost:3801/，或 KS_URL=…；截图在 shots/starmap/）
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, open } from './uikit.mjs';
import { Report } from './lib.mjs';

const R = new Report('星图'), shots = process.argv.includes('--shots'), OUT = join(import.meta.dirname, '..', '..', 'shots', 'starmap');
mkdirSync(OUT, { recursive: true });
const b = await launch();
const bad = (logs) => [...new Set(logs)].filter((l) => !/WebSocket|Failed to load|声音没能打开|GPU stall|ReadPixels|willReadFrequently/.test(l));
/** 打开星图（春夜九点） */
async function chart(size, q = 'season=spring&t=21') {
  const o = await open(b, `?auto&s=yard&${q}&w=clear&flow=0`, size, { wait: 1200 });
  await o.page.evaluate(() => window.__ui.setUi({ sheet: 'stars' }));
  await o.page.waitForFunction(() => window.__starchart?.painted > 1, null, { timeout: 20000 });
  await o.page.waitForTimeout(1700);
  const ev = (f, a) => o.page.evaluate(f, a), wait = (ms) => o.page.waitForTimeout(ms);
  return { ...o, ev, wait };
}
/** 写着的名字：多大、有没有相叠、有没有写到键与小卡底下 */
const names = () => {
  const c = window.__starchart, st = document.querySelector('[data-testid=starmap-stage]').getBoundingClientRect(), S = c.shown, over = [], under = [];
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const a = S[i].box, d = S[j].box; if (a[0] < d[2] - 0.5 && d[0] < a[2] - 0.5 && a[1] < d[3] - 0.5 && d[1] < a[3] - 0.5) over.push(`${S[i].text}×${S[j].text}`); }
  const keys = [...document.querySelectorAll('.starmap-views, .starmap-zoom button, .starmap-side')].map((e) => [e.className, e.getBoundingClientRect()]).filter(([, r]) => r.left < st.right - 1 && r.right > st.left + 1);
  for (const s of S) for (const [n, r] of keys) if (s.box[0] + st.left < r.right - 2 && s.box[2] + st.left > r.left + 2 && s.box[1] + st.top < r.bottom - 2 && s.box[3] + st.top > r.top + 2) under.push(`${s.text}在${n || '键'}底下`);
  return { n: S.length, min: S.length ? Math.min(...S.map((s) => s.size)) : 0, over, under, out: S.filter((s) => s.box[0] < 0 || s.box[1] < 0 || s.box[2] > c.box.w || s.box[3] > c.box.h).length };
};

// —— 一、各种屏 ——
for (const size of ['iphone', 'se', 'android', 'iphoneApp', 'landscape', 'androidLand', 'landApp', 'pad', 'padLand', 'laptop', 'pc', 'big']) {
  const { page, ctx, ev, wait, logs } = await chart(size);
  const g = await ev(() => {
    const r = (s) => { const q = document.querySelector(s)?.getBoundingClientRect(); return q ? [q.left, q.top, q.right, q.bottom] : null; }, c = window.__starchart;
    const all = ['.sheet-stars', '.starmap-stage', '.sheet-head', '.sheet-close', '.starmap-views', '.starmap-zoom', '.starmap-side'].map((s) => [s, r(s)]);
    const keys = [...document.querySelectorAll('.starmap-views button, .starmap-zoom button, .sheet-close')].map((e) => { const q = e.getBoundingClientRect(); return [e.dataset.testid ?? e.className, Math.round(q.width), Math.round(q.height)]; });
    const ps = getComputedStyle(document.documentElement), safe = ['--sat', '--sar', '--sab', '--sal'].map((k) => parseFloat(ps.getPropertyValue(k)) || 0);
    return { all, keys, vw: innerWidth, vh: innerHeight, stage: c.box, R: c.view.R, ppd: c.ppd, mode: c.mode, coarse: matchMedia('(pointer: coarse)').matches, cv: [c.canvas.width, c.canvas.height, c.dpr], safe, scroll: [...document.querySelectorAll('.starmap-side')].map((e) => e.scrollWidth - e.clientWidth) };
  });
  const out = g.all.filter(([, r]) => r && (r[0] < -1 || r[1] < -1 || r[2] > g.vw + 1 || r[3] > g.vh + 1)).map(([s]) => s), part = (g.stage.w * g.stage.h) / (g.vw * g.vh);
  const n = await ev(names);
  R.ok(`${size}：图占了屏的大半，一样也不出界`, part > (g.vw > g.vh ? 0.5 : 0.8) && !out.length && g.scroll.every((v) => v <= 0), `图 ${g.stage.w}×${g.stage.h}（${Math.round(part * 100)}%）${out.join('、')}`);
  // 原来的图最宽 352（外规半径 164）
  R.ok(`${size}：翻开就看得清（外规半径至少 225，原来至多 164；字不小于 12，至少三十个名字）`, g.mode === 'now' && g.R >= 225 && n.min >= 12 && n.n >= 30, `外规 ${Math.round(g.R)}，一度 ${g.ppd.toFixed(2)} 像素，名字 ${n.n} 个，最小 ${n.min}`);
  // 此刻在地平以上、离边上不太近的二十八宿与北斗，一个都不能少
  const miss = await ev(() => {
    const c = window.__starchart, M = c.now.M, L = c.lst + c.view.turn, has = new Set(c.shown.map((s) => s.text));
    return c.g.asts.filter((a) => (a.kind === 0 || a.name === '北斗') && M[3] * a.dir[0] + M[4] * a.dir[1] + M[5] * a.dir[2] > 0.15).filter((a) => { const x = c.view.x + c.view.R * (a.u * Math.sin(L) - a.w * Math.cos(L)), y = c.view.y + c.view.R * (a.u * Math.cos(L) + a.w * Math.sin(L)); return x > 40 && y > 40 && x < c.box.w - 70 && y < c.box.h - 60 && !has.has(a.name) && !has.has(a.name.replace(/宿$/, '')); }).map((a) => a.name);
  });
  R.ok(`${size}：此刻天上的二十八宿与北斗，名字一个不少`, miss.length === 0, miss.join('、'));
  R.ok(`${size}：名字谁也不压谁，不写到键与小卡底下，不出图`, !n.over.length && !n.under.length && !n.out, [...n.over, ...n.under].slice(0, 4).join('、'));
  R.ok(`${size}：键够大`, g.keys.every(([, w, h]) => Math.min(w, h) >= (g.coarse ? 43.5 : 37.5)), g.keys.map((k) => k.join(' ')).join('，'));
  R.ok(`${size}：画布与屏一样细`, Math.abs(g.cv[0] - g.stage.w * g.cv[2]) <= 1 && g.cv[2] >= 1, JSON.stringify(g.cv));
  if (shots) await page.screenshot({ path: join(OUT, `${size}-now.png`) });
  await page.locator('[data-testid=starmap-all]').click(); await wait(900);
  const a = await ev(() => { const c = window.__starchart, v = c.view; return { mode: c.mode, l: v.x - v.R, t: v.y - v.R, r: v.x + v.R, b: v.y + v.R, box: c.box, out: document.querySelector('[data-testid=starmap-out]').disabled }; });
  const cover = await ev(() => { const s = document.querySelector('.starmap-side').getBoundingClientRect(), st = document.querySelector('.starmap-stage').getBoundingClientRect(); return s.left < st.right - 1 ? st.bottom - s.top : 0; });
  const na = await ev(names);
  R.ok(`${size}：全图整张都在（不压在小卡底下），不能再缩小；名字照样不相压`, a.mode === 'all' && a.l >= 0 && a.t >= 0 && a.r <= a.box.w && a.b <= a.box.h - cover && a.out && !na.over.length && na.min >= 12, JSON.stringify({ ...a, cover: Math.round(cover), over: na.over.slice(0, 3) }));
  if (shots) await page.screenshot({ path: join(OUT, `${size}-all.png`) });
  // 放大到一度四个多像素：别的星官的名字也出来了
  await ev(() => window.__starchart.go('now')); await wait(700);
  await ev(() => { const c = window.__starchart; c.step(4.6 / c.ppd > 1 ? 4.6 / c.ppd : 1.5); }); await wait(700);
  const z = await ev(names), zp = await ev(() => window.__starchart.ppd);
  R.ok(`${size}：放大以后名字更密一层（有寻常的星官），还是不相压`, !z.over.length && !z.under.length && z.min >= 12 && (await ev(() => window.__starchart.shown.some((s) => ['天囷', '八谷', '内阶', '文昌', '少微', '三台', '天牢', '明堂', '灵台', '长垣', '天相', '外厨'].includes(s.text)))), `一度 ${zp.toFixed(1)} 像素，名字 ${z.n} 个`);
  if (shots) await page.screenshot({ path: join(OUT, `${size}-zoom.png`) });
  R.ok(`${size}：没有报错`, !bad(logs).length, bad(logs).slice(0, 2).join(' | '));
  await ctx.close();
}

// —— 二、手机：真的触摸 ——
{
  const { page, ctx, ev, wait, logs } = await chart('iphone');
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const st = await ev(() => { const r = document.querySelector('[data-testid=starmap-stage]').getBoundingClientRect(); return [r.left, r.top]; });
  const view = () => ev(() => { const c = window.__starchart; return { ...c.view, mode: c.mode, lst: c.lst }; });
  const at = (x, y) => ev(([x, y]) => { const c = window.__starchart, L = c.lst + c.view.turn, X = (x - c.view.x) / c.view.R, Y = (y - c.view.y) / c.view.R; return [X * Math.sin(L) + Y * Math.cos(L), Y * Math.sin(L) - X * Math.cos(L)]; }, [x, y]);
  const where = (q) => ev(([u, w]) => { const c = window.__starchart, L = c.lst + c.view.turn; return [c.view.x + c.view.R * (u * Math.sin(L) - w * Math.cos(L)), c.view.y + c.view.R * (u * Math.cos(L) + w * Math.sin(L))]; }, q);
  const X = st[0], Y = st[1], mid = [200, 300];
  const pinch = async (from, to, spin = 0, steps = 14) => {
    const p = (d, a) => [[X + mid[0] - d * Math.cos(a), Y + mid[1] - d * Math.sin(a)], [X + mid[0] + d * Math.cos(a), Y + mid[1] + d * Math.sin(a)]];
    await touch('touchStart', ...p(from, 0.3).slice(0, 1)); await touch('touchStart', ...p(from, 0.3));
    for (let i = 1; i <= steps; i++) { const k = i / steps; await touch('touchMove', ...p(from + (to - from) * k, 0.3 + spin * k)); await wait(16); }
    await touch('touchEnd'); await wait(350);
  };
  const v0 = await view(), q0 = await at(...mid);
  await pinch(40, 120);
  const v1 = await view(), p1 = await where(q0);
  R.ok('两指张开三倍：放大三倍，当中那颗星还在当中，图不转', Math.abs(v1.R / v0.R - 3) < 0.15 && Math.hypot(p1[0] - mid[0], p1[1] - mid[1]) < 4 && v1.turn === 0 && v1.mode === 'free', `${(v1.R / v0.R).toFixed(2)} 倍，差 ${Math.hypot(p1[0] - mid[0], p1[1] - mid[1]).toFixed(1)} 像素`);
  R.ok('整页没有跟着放大、滚动', await ev(() => Math.abs((visualViewport?.scale ?? 1) - 1) < 0.01 && scrollX === 0 && scrollY === 0));
  if (shots) await page.screenshot({ path: join(OUT, 'iphone-pinch.png') });
  // 拖动：松手前停一停，不带惯性
  const q1 = await at(150, 200);
  await touch('touchStart', [X + 150, Y + 200]);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', [X + 150 + 6 * i, Y + 200 + 4 * i]); await wait(16); }
  await wait(160); await touch('touchEnd'); await wait(200);
  const p2 = await where(q1);
  R.ok('一指拖动：指头底下那一点跟着走（差不过十来个像素）', Math.hypot(p2[0] - 210, p2[1] - 240) < 12, p2.map((v) => v.toFixed(0)).join(','));
  // 甩一下：松手以后还走一段，自己停
  const f0 = await view();
  await touch('touchStart', [X + 250, Y + 260]);
  // （这里发一回触摸要几十毫秒，比真的手指慢：一回多挪一些，才有甩的快慢）
  for (let i = 1; i <= 4; i++) await touch('touchMove', [X + 250 - 34 * i, Y + 260]);
  await touch('touchEnd');
  const f1 = await view(); await wait(900); const f2 = await view(); await wait(300); const f3 = await view();
  R.ok('甩一下：松手以后还往那边走一段，自己停住', f1.x < f0.x - 30 && f2.x < f1.x - 4 && Math.abs(f3.x - f2.x) < 0.5, `${f0.x.toFixed(0)} → ${f1.x.toFixed(0)} → ${f2.x.toFixed(0)}`);
  // 拧着转：开合时带的一点点不算（上面已看过），拧过十来度才转
  await ev(() => window.__starchart.go('now')); await wait(700);
  const t0 = await view();
  await pinch(90, 90, 0.8);
  const t1 = await view();
  R.ok('两指一拧，图跟着转（十来度以内不算）', t0.turn === 0 && t1.turn < -0.4 && t1.turn > -0.75, `转了 ${((-t1.turn * 180) / Math.PI).toFixed(0)}°（拧了 46°）`);
  // 双击：以那一点放大一倍
  await ev(() => window.__starchart.go('now')); await wait(700);
  const d0 = await view(), qd = await at(140, 260);
  for (let i = 0; i < 2; i++) { await touch('touchStart', [X + 140, Y + 260]); await wait(40); await touch('touchEnd'); await wait(70); }
  await wait(700);
  const d1 = await view(), pd = await where(qd);
  R.ok('双击：以那一点放大一倍', Math.abs(d1.R / d0.R - 2) < 0.05 && Math.hypot(pd[0] - 140, pd[1] - 260) < 6, `${(d1.R / d0.R).toFixed(2)} 倍，差 ${Math.hypot(pd[0] - 140, pd[1] - 260).toFixed(1)}`);
  // 点一颗星：当中最亮的那一颗
  await page.locator('[data-testid=starmap-now]').tap(); await wait(800);
  if (await page.locator('[data-testid=starmap-clear]').count()) { await page.locator('[data-testid=starmap-clear]').tap(); await wait(400); }
  const star = await ev(() => {
    const c = window.__starchart, S = c.data.stars, g = c.g, L = c.lst + c.view.turn;
    for (let i = 0; i < S.n; i++) { const x = c.view.x + c.view.R * (g.u[i] * Math.sin(L) - g.w[i] * Math.cos(L)), y = c.view.y + c.view.R * (g.u[i] * Math.cos(L) + g.w[i] * Math.sin(L)); if (x > 70 && x < c.box.w - 80 && y > 130 && y < c.box.h - 160 && c.data.byStar.has(i) && !c.shown.some((s) => x > s.box[0] - 4 && x < s.box[2] + 4 && y > s.box[1] - 4 && y < s.box[3] + 4)) return { x, y, i, name: c.data.starName(i) }; }
    return null;
  });
  await page.touchscreen.tap(X + star.x + 3, Y + star.y - 2); await wait(900);
  const got = await ev(() => ({ sel: window.__starchart.sel, text: document.querySelector('[data-testid=starmap-info]')?.textContent ?? '' }));
  R.ok(`点一颗星（${star.name}）：出它的名、属哪一宿`, got.sel?.star === star.i && got.text.length > 4, got.text.slice(0, 40));
  if (shots) await page.screenshot({ path: join(OUT, 'iphone-star.png') });
  // 凑近看：推到跟前，整个星官都在小卡上头
  await page.locator('[data-testid=starmap-near]').tap(); await wait(1300);
  const n0 = await ev(() => {
    const c = window.__starchart, a = c.data.asterisms[c.sel.i], L = c.lst + c.view.turn, card = document.querySelector('.starmap-side').getBoundingClientRect(), s = document.querySelector('.starmap-stage').getBoundingClientRect();
    const pts = a.stars.map((i) => [c.view.x + c.view.R * (c.g.u[i] * Math.sin(L) - c.g.w[i] * Math.cos(L)), c.view.y + c.view.R * (c.g.u[i] * Math.cos(L) + c.g.w[i] * Math.sin(L))]);
    return { in: pts.filter(([x, y]) => x > 0 && x < c.box.w && y > 0 && y + s.top < card.top).length, n: pts.length, ppd: c.ppd, name: a.name };
  });
  R.ok(`凑近看：${n0.name}推到跟前，整个都在小卡上头`, n0.ppd > 5 && n0.in === n0.n, JSON.stringify(n0));
  const nn = await ev(names);
  R.ok('小卡长高以后，名字也不写到它与 ＋ － 底下', !nn.under.length && !nn.over.length && nn.min >= 12, nn.under.slice(0, 3).join('、'));
  if (shots) await page.screenshot({ path: join(OUT, 'iphone-near.png') });
  // 点名字也行
  await page.locator('[data-testid=starmap-clear]').tap(); await wait(300);
  await page.locator('[data-testid=starmap-now]').tap(); await wait(900);
  const lab = await ev(() => { const c = window.__starchart, s = c.shown.find((x) => x.sel?.kind === 'ast' && x.box[1] > 130 && x.box[3] < c.box.h - 170 && x.box[0] > 60 && x.box[2] < c.box.w - 80); return { text: s.text, i: s.sel.i, x: (s.box[0] + s.box[2]) / 2, y: (s.box[1] + s.box[3]) / 2 }; });
  await page.touchscreen.tap(X + lab.x, Y + lab.y); await wait(700);
  const li = await ev(() => ({ sel: window.__starchart.sel, text: document.querySelector('[data-testid=starmap-info] b')?.textContent }));
  R.ok(`点名字（${lab.text}）：就是它`, li.sel?.i === lab.i && li.text?.startsWith(lab.text), li.text);
  // 图例
  await page.locator('[data-testid=starmap-clear]').tap(); await wait(300);
  await page.locator('[data-testid=starmap-legend]').tap(); await wait(500);
  const lg = await ev(() => { const r = document.querySelector('.starmap-side').getBoundingClientRect(); return { h: r.height, vh: innerHeight, see: /赤道居中/.test(document.querySelector('.sm-legend').innerText), bottom: r.bottom }; });
  R.ok('图例：点开看得到，不过半屏', lg.see && lg.h < lg.vh * 0.5 && lg.bottom <= lg.vh, JSON.stringify(lg));
  await page.locator('[data-testid=starmap-legend]').tap(); await wait(300);
  // 歇着时不重画
  await wait(1200);
  const i0 = await ev(() => window.__starchart.painted); await wait(1500); const i1 = await ev(() => window.__starchart.painted);
  R.ok('歇着时不重画（一秒半里至多两回）', i1 - i0 <= 2, `${i1 - i0} 回`);
  // 放慢四倍（约当中档安卓）：两指开合时一回画几毫秒
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await ev(() => { const c = window.__starchart, p = c.paint.bind(c); window.__costs = []; c.paint = () => { const t = performance.now(); p(); window.__costs.push(performance.now() - t); }; });
  await pinch(40, 130, 0.2, 24);
  const cost = await ev(() => { const a = window.__costs.slice().sort((x, y) => x - y); return { n: a.length, med: a[a.length >> 1], p90: a[Math.floor(a.length * 0.9)] }; });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  R.ok('放慢四倍，开合时一回也画得及（中位数不过 12 毫秒）', cost.n > 8 && cost.med < 12, `${cost.n} 回，中位 ${cost.med?.toFixed(1)}，九成在 ${cost.p90?.toFixed(1)} 毫秒以内`);
  // 后面的画：开着时少画几帧，收了照旧
  const cap = await ev(() => window.__ks.world.fpsCap);
  await page.locator('[data-testid=sheet-close]').tap(); await wait(600);
  const cap2 = await ev(() => ({ cap: window.__ks.world.fpsCap, chart: !!window.__starchart }));
  R.ok('开着时后面的画少画几帧，收了照旧；收了就拆干净', cap === 15 && cap2.cap === 0 && !cap2.chart, JSON.stringify({ cap, ...cap2 }));
  R.ok('手机这一路没有报错', !bad(logs).length, bad(logs).slice(0, 2).join(' | '));
  await ctx.close();
}

// —— 三、转屏 ——
{
  const { page, ctx, ev, wait } = await chart('iphone');
  await ev(() => { const c = window.__starchart; c.step(3); }); await wait(700);
  const center = () => ev(() => { const c = window.__starchart, p = [(c.pad.l + c.box.w - c.pad.r) / 2, (c.pad.t + c.box.h - c.pad.b) / 2], L = c.lst + c.view.turn, X = (p[0] - c.view.x) / c.view.R, Y = (p[1] - c.view.y) / c.view.R; return { q: [X * Math.sin(L) + Y * Math.cos(L), Y * Math.sin(L) - X * Math.cos(L)], R: c.view.R, mode: c.mode, box: c.box }; });
  const a = await center();
  await page.setViewportSize({ width: 714, height: 393 }); await wait(900);
  const c = await center();
  R.ok('放大着转屏：当中那一点不动，大小不变', Math.hypot(a.q[0] - c.q[0], a.q[1] - c.q[1]) * a.R < 40 && Math.abs(c.R - a.R) < 1 && c.box.w > c.box.h, `差 ${(Math.hypot(a.q[0] - c.q[0], a.q[1] - c.q[1]) * a.R).toFixed(0)} 像素`);
  const n = await ev(names);
  R.ok('转过去以后名字照样不相压', !n.over.length && !n.under.length && n.min >= 12, [...n.over, ...n.under].slice(0, 3).join('、'));
  await ev(() => window.__starchart.go('now')); await wait(700);
  await page.setViewportSize({ width: 393, height: 714 }); await wait(900);
  const d = await ev(() => { const c = window.__starchart, h = c.home('now'); return { mode: c.mode, same: Math.abs(h.R - c.view.R) < 0.5 && Math.abs(h.x - c.view.x) < 0.5 && Math.abs(h.y - c.view.y) < 0.5, blank: (() => { const x = c.canvas.getContext('2d').getImageData(0, 0, c.canvas.width, c.canvas.height).data; let k = 0; for (let i = 3; i < x.length; i += 400) if (x[i]) k++; return k; })() }; });
  R.ok('「此刻」转回来重新铺满，画布不空', d.mode === 'now' && d.same && d.blank > 100, JSON.stringify(d));
  await ctx.close();
}

// —— 四、电脑 ——
{
  const { page, ctx, ev, wait, logs } = await chart('pc');
  const st = await ev(() => { const r = document.querySelector('[data-testid=starmap-stage]').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  const view = () => ev(() => { const c = window.__starchart; return { ...c.view, mode: c.mode }; });
  const at = (x, y) => ev(([x, y]) => { const c = window.__starchart, L = c.lst + c.view.turn, X = (x - c.view.x) / c.view.R, Y = (y - c.view.y) / c.view.R; return [X * Math.sin(L) + Y * Math.cos(L), Y * Math.sin(L) - X * Math.cos(L)]; }, [x, y]);
  const where = (q) => ev(([u, w]) => { const c = window.__starchart, L = c.lst + c.view.turn; return [c.view.x + c.view.R * (u * Math.sin(L) - w * Math.cos(L)), c.view.y + c.view.R * (u * Math.cos(L) + w * Math.sin(L))]; }, q);
  const p = [620, 420], v0 = await view(), q0 = await at(...p);
  await page.mouse.move(st[0] + p[0], st[1] + p[1]);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -120); await wait(40); }
  await wait(300);
  const v1 = await view(), p1 = await where(q0);
  R.ok('滚轮往上：以鼠标那一点放大，那颗星不跑', v1.R > v0.R * 1.5 && Math.hypot(p1[0] - p[0], p1[1] - p[1]) < 2, `${(v1.R / v0.R).toFixed(2)} 倍，差 ${Math.hypot(p1[0] - p[0], p1[1] - p[1]).toFixed(2)} 像素`);
  const q1 = await at(...p);
  await page.mouse.down(); await page.mouse.move(st[0] + p[0] - 140, st[1] + p[1] + 60, { steps: 12 }); await wait(160); await page.mouse.up(); await wait(200);
  const p2 = await where(q1);
  R.ok('按住拖动：鼠标底下那一点跟着走', Math.hypot(p2[0] - (p[0] - 140), p2[1] - (p[1] + 60)) < 6, p2.map((v) => v.toFixed(0)).join(','));
  await page.keyboard.press('0'); await wait(700);
  await page.mouse.move(st[0] + st[2] * 0.75, st[1] + st[3] * 0.4);
  await page.keyboard.down('Shift'); await page.mouse.down(); await page.mouse.move(st[0] + st[2] * 0.62, st[1] + st[3] * 0.75, { steps: 12 }); await page.mouse.up(); await page.keyboard.up('Shift'); await wait(200);
  const t = await view();
  R.ok('按住 Shift 拖动：绕着北极转', Math.abs(t.turn) > 0.3 && Math.abs(t.R - v0.R) < 1, `${((t.turn * 180) / Math.PI).toFixed(0)}°`);
  await page.keyboard.press('0'); await wait(700);
  const z = await view();
  await page.keyboard.press('+'); await wait(450); const k1 = await view();
  await page.keyboard.press('ArrowRight'); await wait(400); const k2 = await view();
  await page.keyboard.press('-'); await wait(450); await page.keyboard.press('-'); await wait(450); await page.keyboard.press('-'); await wait(450); const k3 = await view();
  R.ok('键盘：0 回到此刻，＋ 放大，→ 往右看，－ 缩到全图', z.turn === 0 && z.mode === 'now' && k1.R > z.R * 1.5 && k2.x < k1.x - 40 && k3.mode === 'all', JSON.stringify([z.mode, +(k1.R / z.R).toFixed(2), Math.round(k2.x - k1.x), k3.mode]));
  R.ok('方向键没有让人走起来', await ev(() => window.__ks.player.speed < 0.05));
  R.ok('右边一栏：怎么看、图例都写着，不另出「图例」的键', await ev(() => /赤道居中/.test(document.querySelector('.starmap-side').innerText) && getComputedStyle(document.querySelector('[data-testid=starmap-legend]')).display === 'none'));
  await page.locator('[data-testid=starmap-now]').click(); await wait(700);
  const star = await ev(() => { const c = window.__starchart, i = c.data.asterisms.findIndex((a) => a.name === '北斗'), s = c.data.dipper[0], L = c.lst + c.view.turn; return { i, x: c.view.x + c.view.R * (c.g.u[s] * Math.sin(L) - c.g.w[s] * Math.cos(L)), y: c.view.y + c.view.R * (c.g.u[s] * Math.cos(L) + c.g.w[s] * Math.sin(L)) }; });
  await page.mouse.click(st[0] + star.x, st[1] + star.y); await wait(500);
  R.ok('点北斗的头一颗：右边出「北斗」', /北斗/.test(await ev(() => document.querySelector('[data-testid=starmap-info]')?.textContent ?? '')), await ev(() => document.querySelector('[data-testid=starmap-info]')?.textContent?.slice(0, 40) ?? ''));
  if (shots) await page.screenshot({ path: join(OUT, 'pc-star.png') });
  // 昼夜换色：画里的墨跟着换（夜里九点与上午十点各开一页）
  // 看一颗亮星正中的颜色
  const dot = () => { const c = window.__starchart, [x, y] = c.bright; return c.canvas.getContext('2d').getImageData(Math.round(x * c.dpr), Math.round(y * c.dpr), 1, 1).data[0]; };
  await page.locator('[data-testid=starmap-clear]').click().catch(() => 0); await wait(500);
  const night = await ev(dot);
  const D = await chart('pc', 'season=spring&t=10');
  const day = await D.ev(dot);
  await D.ctx.close();
  R.ok('昼夜换色：夜里是月白的墨，白天是黑的', night > 180 && day < 90, `${night} → ${day}`);
  R.ok('电脑这一路没有报错', !bad(logs).length, bad(logs).slice(0, 2).join(' | '));
  await ctx.close();
}
process.exitCode = R.done();
await b.close();
