// 点签检查：园里此刻做得成的每一件事，从它四周几处走得到的地方，真的去点那枚签（手机上是真的触摸），点了以后——
//   要么人走过去（或淡一淡就到跟前）做起来，要么说一句为什么做不成；**不能没有下文**（第八轮试玩：碓房的「舂米」点了没反应）。
//
// 怎么查：
//   · 几幕（季、时辰、天气各不同，另有一幕行囊里带着麦捆、谷子），每一幕一页，几页一起跑；一件事至多在两幕里查（人走来走去，三幕）。
//   · 每一件在四周四个方向各挑一处开阔的、站得住的地方（离得看得见签那么近），站过去面朝它；签出在画面上、点得到
//     （手指落下去最上面的那样东西就是它）才点。没出的：该出而没出（那一点在画面里、不压在界面底下、往上放得下——照 Hud.tsx 的摆法算）
//     算没过；本就不出的（那一点在画面外、压在界面底下、四周占满了）记下来。
//   · 点完不等真的时间：停了主循环，自己一步一步推世界（每四分之一秒画一帧），推到做起来、说了话、没了下文，或过了一分钟。
//   · 记着是怎么到的：走到的；走到一米二以内站过去的；走不到、淡一淡送到的（这种位置多半有毛病，单列出来看）；隔着溪绕远、淡一淡送到的。
//
// 用法：node tests/play/labels.mjs [尺寸，默认 iphone] [--only=舂米,ox] [--scene=冬晨,夏夜] [--n=4] [--jobs=4] [--json=文件]
//   要开发服务器（会 import /src 里的模块）。退出码：有一处没有下文就是 1。
import { writeFileSync } from 'node:fs';
import { SIZES, launch, markRules, markState, open } from './uikit.mjs';

const arg = (k, d = null) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const size = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'iphone';
const only = arg('only')?.split(',') ?? null, sceneOnly = arg('scene')?.split(',') ?? null;
const N = Number(arg('n', 4)), JOBS = Number(arg('jobs', 4)), json = arg('json');
if (!SIZES[size]) { console.log(`没有这个尺寸：${size}`); process.exit(2); }
const touch = !!SIZES[size].mobile, RULES = markRules();

/** [名字, 季, 时辰, 天气, 先做点什么] */
const SCENES = [
  ['春晨', 'spring', 9.5, 'clear'],
  ['夏午后', 'summer', 14.5, 'clear'],
  ['秋晨', 'autumn', 10.2, 'clear'],
  ['冬晨', 'winter', 10.9, 'clear'],
  ['冬雪', 'winter', 11, 'snow'],
  ['夏夜', 'summer', 21.5, 'clear'],
  ['春昏', 'spring', 17.9, 'clear'],
  ['秋雨', 'autumn', 9.2, 'rain'],
  ['秋收', 'autumn', 13.2, 'clear', 'harvest'],
].filter(([name]) => !sceneOnly || sceneOnly.includes(name));

/** 放进页面里的那一套：推世界、挑站的地方、看签、等下文 */
async function setup(page, prep) {
  await page.evaluate(async (prep) => {
    const k = window.__ks, W = window.__walk, w = k.world, p = k.player;
    const L = (window.__labels = { notes: [], fails: [], fades: 0, hits: [] });
    for (const t of ['pointerdown', 'click']) window.addEventListener(t, (e) => L.hits.push(`${t}→${e.target?.closest?.('[data-id]')?.dataset.id ?? e.target?.className?.baseVal ?? e.target?.className ?? e.target?.tagName}`), true);
    if (prep === 'harvest') {
      // 收成的时节：行囊里有麦捆、谷穗、谷子、麦粒，场上有一堆没扬的
      const { farmOf } = await import('/src/world/farm/index.ts');
      const F = farmOf(k);
      for (const [id, n] of [['gu', 6], ['wheat', 6], ['milletEar', 8]]) k.bag.add(id, n, { quiet: true });
      F.st.floor.heap = Math.max(F.st.floor.heap, 8); F.yardChanged?.(); F.changed?.();
    }
    const note0 = k.events.note;
    k.events.note = (text, kind) => { L.notes.push(text); note0?.(text, kind); };
    const travel0 = k.nav.travel.bind(k.nav);
    k.nav.travel = (fn) => { L.fades++; return travel0(fn); };
    const goTo0 = p.goTo.bind(p);
    p.goTo = (x, z, o = {}) => goTo0(x, z, { ...o, fail: () => { L.fails.push(+Math.hypot(p.pos.x - x, p.pos.z - z).toFixed(2)); o.fail?.(); } });
    w.stop();
    const tick = () => new Promise((r) => setTimeout(r, 0));
    /** 推 sec 秒（一步三十分之一秒，每四分之一秒画一帧、让出一下）；until 为真就停，返回推了多久 */
    L.step = async (sec, until) => {
      let t = 0;
      while (t < sec) {
        for (let i = 0; i < 8 && t < sec; i++, t += 1 / 30) { w.time += 1 / 30; for (const f of w.tick) f(1 / 30, w.time); if (until?.()) { w.render(); return t; } }
        w.render();
        await tick();
        if (until?.()) return t;
      }
      return t;
    };
    /** 这一处是不是开阔的地（从这里走得出去一大片：不是围起来的一小块、不是水里的一块石头） */
    const open = (x, z) => {
      const C = 0.5, seen = new Set(), q = [[0, 0]], y0 = W.standable(x, z);
      if (y0 == null) return false;
      const Y = new Map([['0,0', y0]]);
      seen.add('0,0');
      while (q.length && seen.size < 700) {
        const [i, j] = q.shift(), y = Y.get(`${i},${j}`);
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const key = `${i + a},${j + b}`;
          if (seen.has(key)) continue;
          const g = W.standable(x + (i + a) * C, z + (j + b) * C);
          if (g == null || Math.abs(g - y) > W.STEP_MAX) continue;
          seen.add(key); Y.set(key, g); q.push([i + a, j + b]);
        }
      }
      return seen.size >= 700;
    };
    const rnd = (() => { let s = 20261128; return () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 8) / 16777216; }; })();
    /** 这件事此刻在哪、四周四个方向各一处站的地方 */
    L.starts = (id, n) => {
      const th = k.things.find((x) => x.id === id);
      if (!th || (th.on && !th.on())) return null;
      const s = th.spot, R = th.see <= 8 ? [2.6, 4, 5.6] : [4.5, 7.5, 11];
      const out = [], turn = rnd() * Math.PI * 2;
      for (let q = 0; q < n; q++) {
        let hit = null;
        for (let t = 0; t < 14 && !hit; t++) {
          const a = turn + ((q + rnd()) / n) * Math.PI * 2, r = Math.min(th.see - 1.5, R[Math.floor(rnd() * R.length)]);
          const x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r;
          if (W.standable(x, z) != null && open(x, z)) hit = [+x.toFixed(2), +z.toFixed(2)];
        }
        if (hit) out.push(hit);
      }
      return out;
    };
    /** 站过去、面朝那件事，推到镜头落定 */
    L.place = async (id, x, z) => {
      if (k.act) k.exitAct();
      await L.step(2, () => !p.locked && !k.act);
      const th = k.things.find((q) => q.id === id), s = th.spot;
      if (th.on && !th.on()) return { on: false };
      p.teleport(x, z, Math.atan2(s.x - x, s.z - z)); k.nav.snapBehind?.();
      await L.step(0.8);
      const m = k.markers.find((q) => q.id === id);
      return { on: !th.on || th.on(), m: m ? { v: m.visible, near: m.near, d: +m.dist.toFixed(1) } : null };
    };
    /** 点下去以后：推到有下文（或一分钟） */
    L.follow = async (id, max) => {
      let quiet = 0;
      const said = L.notes.length;
      const end = () => {
        if (k.act) return true;
        // 没在做、没在去、也没在淡：这一下没有下文了（多等几步，免得刚好卡在换手的那一帧）
        quiet = !k.pendingAct && !k.nav.busy ? quiet + 1 : 0;
        return quiet > 12;
      };
      const t = await L.step(max, end);
      const notes = L.notes.slice(said), at = [+p.pos.x.toFixed(2), +p.pos.z.toFixed(2)];
      const how = { t: +t.toFixed(1), fails: L.fails.splice(0), fades: L.fades, notes, at };
      L.fades = 0;
      if (k.act?.id === id) return { r: 'start', ...how };
      if (k.act) return { r: 'other', act: k.act.id, ...how };
      if (quiet > 12) return { r: notes.length ? 'said' : 'silent', ...how };
      return { r: 'timeout', pending: k.pendingAct, left: (p.path ?? []).length, ...how };
    };
    L.reset = () => { L.fails.length = 0; L.fades = 0; L.notes.length = 0; L.hits.length = 0; };
  }, prep ?? null);
}

async function page1(b, scene) {
  const [name, season, t, w, prep] = scene;
  const got = await open(b, `?auto&s=yard&t=${t}&season=${season}&w=${w}&flow=0`, size, { wait: 600, storage: { 'anlewo:labels': '1' } });
  if (got.page.__fatal) throw new Error(`${name} 的页面没起来：${got.page.__fatal.slice(0, 160)}`);
  await setup(got.page, prep);
  await got.page.evaluate(() => window.__labels.step(2));
  return got;
}

const b = await launch();
const t0 = Date.now();
// 一、先看每一幕里此刻有哪些事
const avail = new Map();
for (const sc of SCENES) {
  const { page, ctx } = await page1(b, sc);
  const ids = await page.evaluate(() => { const k = window.__ks; return k.things.filter((th) => th.kind === 'act' && (!th.on || th.on())).map((th) => [th.id, th.label]); });
  for (const [id, label] of ids) { if (!avail.has(id)) avail.set(id, { label, scenes: [] }); avail.get(id).scenes.push(sc[0]); }
  await ctx.close();
}
// 二、哪一件在哪几幕里查：看景的六十四处各一幕，人（走来走去）三幕，别的头一幕与末一幕
const plan = new Map(SCENES.map((s) => [s[0], []]));
let picked = 0;
for (const [id, { label, scenes }] of avail) {
  if (only && !only.some((o) => id.includes(o) || label.includes(o))) continue;
  picked++;
  const use = id.startsWith('xiang:') ? scenes.slice(0, 1) : id.startsWith('talk:') ? [scenes[0], scenes[Math.floor(scenes.length / 2)], scenes.at(-1)] : [scenes[0], scenes.at(-1)];
  for (const s of new Set(use)) plan.get(s).push(id);
}
console.log(`${size}（${touch ? '触摸' : '鼠标'}）：${SCENES.length} 幕里一共 ${avail.size} 件事${only ? `，挑了 ${picked} 件` : ''}，每件至多 ${N} 处，${[...plan.values()].reduce((a, v) => a + v.length, 0)} 件次`);

// 三、一件一件、一处一处地点
const rows = [];
const first = (id) => (id === 'farm:thresh' ? 0 : id.startsWith('talk:') ? 1 + avail.get(id).scenes.length : 100);
async function run(sc) {
  const ids = plan.get(sc[0]).sort((a, b) => first(a) - first(b));
  if (!ids.length) return;
  const { page, ctx, logs } = await page1(b, sc);
  for (const id of ids) {
    const label = avail.get(id).label;
    for (let i = 0; i < N; i++) {
      // 人与牲口会走动：每一处都照它此刻在哪重新挑
      const st = await page.evaluate(([id, n]) => window.__labels.starts(id, n), [id, N]);
      if (!st) { rows.push({ sc: sc[0], id, label, i, r: 'off' }); break; }
      const at = st[i];
      if (!at) { rows.push({ sc: sc[0], id, label, i, r: 'nospot' }); continue; }
      const where = await page.evaluate(([id, x, z]) => window.__labels.place(id, x, z), [id, at[0], at[1]]);
      if (!where.on) { rows.push({ sc: sc[0], id, label, i, at, r: 'off' }); continue; }
      // 界面那一边隔几帧才重摆签：等它落定（有的要等先前那枚淡出去）
      let look = { shown: false };
      for (let n = 0, last = null, bad = 0; n < 24; n++) {
        await page.waitForTimeout(n < 8 ? 60 : 110);
        look = await page.evaluate(markState, [id, RULES]);
        if (look.shown && look.tap && last?.shown && Math.hypot(look.x - last.x, look.y - last.y) < 1) break;
        if (!look.shown && !look.should && n >= 8) break;
        if ((look.should || (look.shown && !look.tap)) && n >= 8 && ++bad >= 8) break;
        last = look;
      }
      if (look.shown && !look.tap) { rows.push({ sc: sc[0], id, label, i, at, r: 'covered', over: look.over }); continue; }
      if (!look.shown) { rows.push({ sc: sc[0], id, label, i, at, r: look.should ? 'lost' : 'hidden', why: look.why, marks: look.marks, keys: look.keys }); continue; }
      await page.evaluate(() => window.__labels.reset());
      if (touch) await page.touchscreen.tap(look.x, look.y); else await page.mouse.click(look.x, look.y);
      await page.waitForTimeout(40);
      const hit = await page.evaluate(() => window.__labels.hits.splice(0).join(' '));
      const res = await page.evaluate(([id, max]) => window.__labels.follow(id, max), [id, 60]);
      res.hit = hit;
      rows.push({ sc: sc[0], id, label, i, w: look.w, h: look.h, ...res, at, end: res.at });
    }
    await page.evaluate(async () => { const k = window.__ks; if (k.act) k.exitAct(); await window.__labels.step(1.5); });
  }
  for (const l of [...new Set(logs)].filter((l) => /pageerror|出错/.test(l)).slice(0, 4)) console.log(`  ! ${sc[0]}：${l}`);
  if (logs.some((l) => /pageerror/.test(l))) rows.push({ sc: sc[0], id: '-', label: '页面报错', i: 0, r: 'error' });
  await ctx.close();
}
const queue = [...SCENES];
await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, async () => { while (queue.length) { const sc = queue.shift(); try { await run(sc); } catch (e) { rows.push({ sc: sc[0], id: '-', label: '没跑完', i: 0, r: 'error' }); console.log(`  ! ${sc[0]} 没跑完：${String(e).slice(0, 300)}`); } } }));
await b.close();

// 四、看结果
const tapped = rows.filter((r) => ['start', 'said', 'silent', 'other', 'timeout'].includes(r.r));
const BAD = new Set(['silent', 'other', 'timeout', 'covered', 'lost', 'error']);
const bad = rows.filter((r) => BAD.has(r.r));
const how = (r) => (r.fades && r.fails?.length ? '走不到，淡过去' : r.fades ? '绕远，淡过去' : r.fails?.length ? `走到${r.fails.at(-1)}米处站过去` : '走到');
const count = (f) => tapped.filter((r) => r.r === 'start' && f(r)).length;
console.log(`点了 ${tapped.length} 回：做起来 ${count(() => true)}（走到 ${count((r) => !r.fades && !r.fails?.length)}、走到一米二以内站过去 ${count((r) => !r.fades && r.fails?.length)}、绕远淡过去 ${count((r) => r.fades && !r.fails?.length)}、走不到淡过去 ${count((r) => r.fades && r.fails?.length)}），说了一句 ${tapped.filter((r) => r.r === 'said').length}，没有下文 ${bad.filter((r) => r.r === 'silent').length}，别的没过 ${bad.filter((r) => r.r !== 'silent').length}`);
const ts = tapped.filter((r) => r.r === 'start').map((r) => r.t).sort((x, y) => x - y);
if (ts.length) console.log(`从点到做起来：一半在 ${ts[Math.floor(ts.length / 2)]} 秒以内，九成在 ${ts[Math.floor(ts.length * 0.9)]} 秒以内，最久 ${ts.at(-1)} 秒`);
// 回回都走不到、靠淡过去的：位置多半有毛病
const byId = new Map();
for (const r of tapped) { if (!byId.has(r.id)) byId.set(r.id, []); byId.get(r.id).push(r); }
const stuck = [...byId].filter(([, v]) => v.some((r) => r.r === 'start') && v.filter((r) => r.r === 'start').every((r) => r.fades && r.fails?.length));
if (stuck.length) console.log(`回回都走不到、只能淡过去的（看看它的位置）：${stuck.map(([id, v]) => `${id}（${v[0].label}）`).join('、')}`);
// 哪些事一回也没点到，为什么
const never = [...new Set(rows.map((r) => r.id))].filter((id) => id !== '-' && !byId.has(id));
if (never.length) console.log(`一回也没点到签的（${never.length} 件）：${never.map((id) => { const rs = rows.filter((r) => r.id === id); const kinds = [...new Set(rs.map((r) => r.r))].join('/'); return `${id}（${rs[0].label}，${kinds}）`; }).join('、')}`);
const small = [...byId.values()].flat().filter((r) => r.h < 44);
if (small.length) console.log(`签的高度不到 44：${[...new Set(small.map((r) => `${r.id} ${r.w}×${r.h}`))].slice(0, 6).join('、')}`);
for (const r of bad) console.log(`✗ ${r.sc} ${r.id}（${r.label}）从 (${r.at?.join(', ') ?? ''})：${{ silent: '没有下文', other: `做起来的是 ${r.act}`, timeout: `一分钟还没到（还剩 ${r.left} 个拐点）`, covered: `签被「${r.over}」压着`, lost: `签该出没出（${r.why}）`, error: '出错' }[r.r]}${r.t != null ? `，${how(r)}，停在 (${r.end})，${r.t} 秒` : ''}${r.notes?.length ? `，说了「${r.notes.join('；')}」` : ''}${r.hit ? `（点到：${r.hit}）` : ''}`);
if (json) writeFileSync(json, JSON.stringify(rows));
for (const r of bad.filter((q) => q.r === 'lost').slice(0, 6)) console.log(`    ${r.id}：markers ${JSON.stringify(r.marks)}；出了的键 ${(r.keys ?? []).join('  ')}`);
const whys = {};
for (const r of rows.filter((q) => q.r === 'hidden')) whys[r.why] = (whys[r.why] ?? 0) + 1;
console.log(`本就不出签的 ${rows.filter((q) => q.r === 'hidden').length} 处：${Object.entries(whys).map(([w, n]) => `${w} ${n}`).join('，')}`);
const all = tapped.length + rows.filter((r) => ['covered', 'lost', 'error'].includes(r.r)).length;
console.log(`${all - bad.length}/${all} 通过${bad.length ? `　未过：${[...new Set(bad.map((r) => r.id))].join('、')}` : ''}（${((Date.now() - t0) / 60000).toFixed(1)} 分钟）`);
process.exitCode = bad.length ? 1 : 0;
