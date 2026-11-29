// 怎么开始一件事（Anlewo.enterAct），拿碓房的「舂米」试（第八轮试玩：点了没反应）：
//   一、舂米人与驴各在与不在，从几面、两岸看过去：该出的签都出了（那一点在画面里、不压在界面底下、往上放得下就该出）；
//       手机点签、点那方印，电脑点签、按 E，都做得起来；
//   二、没有谷子时替孙家翻一臼（不得米），有谷子时舂成米、半路罢了谷子还在；
//   三、半路自己走开、淡着的时候动一动、路上改点别的：前一件作罢，过后不会自己冒出来；
//   四、路走不通（被挡死了）：淡一淡送到跟前照样做起来；路上这件事没有了（收了摊、天黑了）：说一句，不硬做。
// 用法：node tests/play/enter.mjs（要开发服务器；网址 KS_URL）
import { SIZES, dir, launch, markRules, markState, open, shot } from './uikit.mjs';

const RULES = markRules();
/** 一枚签出了没有（摆签的那一边隔几帧才重量一回界面，所以等它定下来）：该出而没出，连看五回都这样才算 */
async function label(page, id) {
  let s = null;
  for (let i = 0, bad = 0; i < 14 && bad < 5; i++) {
    await page.waitForTimeout(i ? 140 : 260);
    s = await page.evaluate(markState, [id, RULES]);
    if (s.shown && s.tap) return s;
    if (!s.shown && !s.should) { if (i > 2) return s; } else if (s.should) bad++;
  }
  return s;
}

let pass = 0, all = 0;
const failed = [];
const ok = (name, v, info = '') => { all++; if (v) pass++; else failed.push(name); console.log(`  ${v ? '✓' : '✗'} ${name}${info !== '' ? `　${info}` : ''}`); };
dir('enter');

const setup = (page) => page.evaluate(async () => {
  const k = window.__ks, w = k.world, p = k.player, W = window.__walk;
  const site = await import('/src/world/site.ts');
  const Mi = site.SITE.more.mill, st = site.streamAt(Mi.x, Mi.z), l = Math.hypot(st.tx, st.tz), tx = st.tx / l, tz = st.tz / l;
  w.stop();
  const S = (window.__E = { notes: [], fades: 0 });
  /** 碓屋自己的坐标（x 顺流、z 朝溪）→ 世界 */
  S.G = (a, c) => [Mi.x + a * tx - c * tz, Mi.z + a * tz + c * tx];
  S.go = async (sec, until) => { let t = 0; while (t < sec - 1e-6) { w.time += 1 / 30; for (const f of w.tick) f(1 / 30, w.time); t += 1 / 30; if (until?.()) { w.render(); return t; } if (Math.round(t * 30) % 8 === 0) { w.render(); await new Promise((r) => setTimeout(r, 0)); } } w.render(); return t; };
  S.stand = (a, c) => { const [x, z] = S.G(a, c); return W.standable(x, z) != null; };
  S.put = async (a, c) => {
    if (k.act) k.exitAct();
    await S.go(2, () => !p.locked && !k.act);
    k.keyMove.set(0, 0); k.stick.set(0, 0);
    const [x, z] = S.G(a, c), s = k.acts['farm:pound'].spot;
    p.teleport(x, z, Math.atan2(s.x - x, s.z - z)); k.nav.snapBehind();
    await S.go(0.9);
    S.notes.length = 0; S.fades = 0;
    return k.near?.id ?? null;
  };
  S.wait = async (id, max = 60) => { const t = await S.go(max, () => k.act?.id === id || (!k.pendingAct && !k.nav.busy)); return { ok: k.act?.id === id, t: +t.toFixed(1), fades: S.fades, notes: [...S.notes], act: k.act?.id ?? null }; };
  const n0 = k.events.note; k.events.note = (t, kd) => { S.notes.push(t); n0?.(t, kd); };
  const tr = k.nav.travel.bind(k.nav); k.nav.travel = (f) => { S.fades++; return tr(f); };
});
const ev = (page, f, a) => page.evaluate(f, a);
const b = await launch();
// 碓屋自己的坐标里的几处：西边、西南水边、西北、北墙外、东头；南岸两处
const SPOTS = [['西边', -10, -0.8], ['西南水边', -8, 0.2], ['西北', -8, -7], ['北墙外', -1.5, -8], ['东头', 7, -3], ['南岸（对面）', -3, 7.5], ['南岸偏东', 4, 7.5]];

// —— 一（先看签出了没有） ——
for (const size of ['iphone', 'se']) for (const [hour, who] of [[14.4, '舂米人在'], [12.2, '舂米人不在']]) {
  const { page, ctx } = await open(b, `?auto&s=yard&t=${hour}&season=winter&w=clear&flow=0`, size, { wait: 900 });
  await setup(page);
  await ev(page, () => window.__E.go(20));
  for (const donkey of [true, false]) {
    // 驴不在：它的签不出（看的是签怎么摆，驴自己站在哪不管）
    await ev(page, (on) => { const th = window.__ks.things.find((t) => t.id === 'donkey'); if (th) { th.on0 ??= th.on; th.on = on ? th.on0 : () => false; } }, donkey);
    const at = [], no = [], bad = [];
    for (const [name, a, c] of SPOTS) {
      if (!(await ev(page, ([a, c]) => window.__E.stand(a, c), [a, c]))) continue;
      await ev(page, ([a, c]) => window.__E.put(a, c), [a, c]);
      const s = await label(page, 'farm:pound');
      if (s.shown && s.tap) at.push(name);
      else if (s.shown || s.should) { bad.push(`${name}：${JSON.stringify(s)}`); await shot(page, `nolabel-${size}-${who === '舂米人在' ? 'with' : 'alone'}-${donkey ? 'donkey' : 'none'}-${name}`, 'enter'); }
      else no.push(`${name}（${s.why}）`);
    }
    ok(`${size} ${who}、驴${donkey ? '在' : '不在'}：该出的「舂米」都出了、点得到`, bad.length === 0 && at.length >= 5, `出了 ${at.length} 处${no.length ? `；本就不出：${no.join('、')}` : ''}${bad.length ? `；该出没出：${bad.join('；')}` : ''}`);
  }
  await ctx.close();
}

// —— 一（再点） ——
for (const [size, hour, who] of [['iphone', 14.4, '舂米人在'], ['iphone', 12.2, '舂米人不在'], ['laptop', 14.4, '舂米人在']]) {
  const touch = !!SIZES[size].mobile;
  const { page, ctx, logs } = await open(b, `?auto&s=yard&t=${hour}&season=winter&w=clear&flow=0`, size, { wait: 900 });
  await setup(page);
  // 让舂米人走到位（或走开）
  await ev(page, () => window.__E.go(20));
  let by = 0, n = 0, far = 0, slow = 0, lost = 0;
  const miss = [];
  for (const [name, a, c] of SPOTS) {
    if (!(await ev(page, ([a, c]) => window.__E.stand(a, c), [a, c]))) continue;
    await ev(page, ([a, c]) => window.__E.put(a, c), [a, c]);
    const q = await label(page, 'farm:pound');
    if (!q.shown || !q.tap) { if (q.shown || q.should) { lost++; miss.push(`${name}该出没出：${JSON.stringify(q)}`); } else miss.push(`${name}本就不出（${q.why}）`); continue; }
    n++;
    if (touch) await page.touchscreen.tap(q.x, q.y); else await page.mouse.click(q.x, q.y);
    await page.waitForTimeout(40);
    const r = await ev(page, () => window.__E.wait('farm:pound'));
    if (r.ok) by++; else miss.push(`${name}：${JSON.stringify(r)}`);
    if (r.fades) far++;
    slow = Math.max(slow, r.t);
  }
  ok(`${size} ${who}：从几面点签都做得起来（两岸都试）`, n >= 5 && by === n && !lost, `${by}/${n}，其中 ${far} 处隔着溪淡过去，最久 ${slow} 秒${miss.length ? '；' + miss.join('，') : ''}`);
  // 走近了：手机点那方印，电脑按 E
  const near = await ev(page, () => window.__E.put(-5.2, -0.6));
  await page.waitForTimeout(300);
  if (touch) { const r = await page.getByTestId('act-key').boundingBox(); const txt = await page.getByTestId('act-key').textContent(); ok(`${size} ${who}：走近了出那方印`, !!r && r.width >= 44 && r.height >= 44, `「${txt}」${Math.round(r?.width ?? 0)}×${Math.round(r?.height ?? 0)}，near=${near}`); if (r) await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); }
  else await page.keyboard.press('e');
  await page.waitForTimeout(40);
  // 离舂米人更近时，「做」的是跟他说话：那也算有下文
  const got = await ev(page, () => window.__E.go(20, () => !!window.__ks.act).then(() => window.__ks.act?.id ?? null));
  ok(`${size} ${who}：${touch ? '点那方印' : '按 E'}，近处那件事就做起来`, got === near, `${near} → ${got}`);
  if (got === 'farm:pound' && size === 'iphone') { await ev(page, () => window.__E.go(1.8)); await shot(page, `pound-${who === '舂米人在' ? 'with' : 'alone'}`, 'enter'); }
  const bad = logs.filter((l) => /pageerror|出错/.test(l));
  if (bad.length) ok(`${size} ${who}：没有报错`, false, bad[0]);
  await ctx.close();
}

// —— 二、三、四 ——
{
  const { page, ctx, logs } = await open(b, '?auto&s=yard&t=12.2&season=winter&w=clear&flow=0', 'iphone', { wait: 900 });
  await setup(page);
  const bag = () => ev(page, () => { const B = window.__ks.bag; return { gu: B.count('gu'), millet: B.count('millet') }; });
  const stir = async (n) => ev(page, async (n) => { const k = window.__ks, ham = k.build.parts.millHammer; for (let i = 0; i < n && k.act?.state.hold; i++) { await window.__E.go(6, () => (ham.userData.lift ?? 0) > 0.62 && (ham.userData.lift ?? 0) < 0.95); k.cmd('stir', 'down'); await window.__E.go(0.1); k.cmd('stir', 'up'); await window.__E.go(1.2); } return k.act?.state.text ?? ''; }, n);
  const start = async () => { await ev(page, () => window.__E.put(-7, -0.6)); await ev(page, () => window.__ks.use('farm:pound')); return ev(page, () => window.__E.wait('farm:pound')); };

  // 有谷子：半路罢了谷子还在；舂完得米
  await ev(page, () => window.__ks.bag.add('gu', 5, { quiet: true }));
  const b0 = await bag();
  await start(); await stir(2);
  await ev(page, () => window.__ks.cmd('done')); await ev(page, () => window.__E.go(1.5));
  const b1 = await bag();
  ok('舂到一半罢了：谷子还在，没有米', b1.gu === b0.gu && b1.millet === b0.millet, JSON.stringify([b0, b1]));
  await start(); const txt = await stir(8); await ev(page, () => window.__ks.cmd('done')); await ev(page, () => window.__E.go(1.5));
  const b2 = await bag();
  ok('舂完：谷子变成小米', /小米/.test(txt) && b2.gu < b1.gu && b2.millet > b1.millet, JSON.stringify([b1, b2]));
  // 没有谷子（行囊里、缸里都没有）：走到跟前照样有签，替孙家翻一臼，不得米
  await ev(page, async () => { const { farmOf } = await import('/src/world/farm/index.ts'); const k = window.__ks; k.bag.take('gu', k.bag.count('gu'), { quiet: true }); farmOf(k).st.pantry.gu = true; });
  await ev(page, () => window.__E.put(-9, -0.8));
  const lab = await label(page, 'farm:pound');
  await ev(page, () => { window.__ks.player.teleport(0, 12, 0); return window.__E.go(0.3); });
  const farOn = await ev(page, () => window.__ks.things.find((t) => t.id === 'farm:pound').on());
  ok('没有谷子：走到碓房跟前照样有签，离得远时不算（「今日」里不列）', lab.shown && lab.tap && !farOn);
  const r0 = await start();
  const hint = await ev(page, () => window.__ks.act?.state.hint ?? '');
  const help = await stir(8);
  await ev(page, () => window.__ks.cmd('done')); await ev(page, () => window.__E.go(1.5));
  const b3 = await bag();
  ok('没有谷子：替孙家翻一臼，翻完说一句，不得米', r0.ok && /孙家/.test(hint) && /孙家/.test(help) && b3.millet === b2.millet && b3.gu === 0, help.slice(0, 24));

  // 半路自己走开
  await ev(page, () => window.__E.put(-12, -0.8));
  await ev(page, () => window.__ks.use('farm:pound'));
  await ev(page, () => window.__E.go(1));
  const going = await ev(page, () => window.__ks.pendingAct);
  await ev(page, () => { window.__ks.stick.set(0, -0.9); return window.__E.go(0.3).then(() => { window.__ks.stick.set(0, 0); return window.__E.go(12); }); });
  let s = await ev(page, () => ({ act: window.__ks.act?.id ?? null, pending: window.__ks.pendingAct }));
  ok('半路自己走开：作罢，过后不会自己做起来', going === 'farm:pound' && !s.act && !s.pending);
  // 路上改点别的：只做后点的那一件
  await ev(page, () => window.__E.put(-12, -0.8));
  const other = await ev(page, () => { const k = window.__ks, p = k.player.pos; return k.things.filter((t) => t.kind === 'act' && t.id !== 'farm:pound' && t.id.startsWith('xiang:') && (!t.on || t.on())).map((t) => [t.id, Math.hypot(t.spot.x - p.x, t.spot.z - p.z)]).sort((a, c) => a[1] - c[1])[0]; });
  await ev(page, () => window.__ks.use('farm:pound')); await ev(page, () => window.__E.go(0.8));
  await ev(page, (id) => window.__ks.use(id), other[0]);
  const r1 = await ev(page, (id) => window.__E.wait(id, 90), other[0]);
  await ev(page, () => window.__ks.exitAct()); await ev(page, () => window.__E.go(8));
  s = await ev(page, () => ({ act: window.__ks.act?.id ?? null, pending: window.__ks.pendingAct }));
  ok('路上改点别的：做的是后点的那一件，前一件不再冒出来', r1.ok && !s.act && !s.pending, `${other[0]}，${r1.t} 秒`);
  // 隔着溪：淡过去；淡着的时候动一动，作罢
  await ev(page, () => window.__E.put(-3, 7.5));
  const xz = await ev(page, () => { const p = window.__ks.player.pos; return [p.x, p.z]; });
  await ev(page, () => window.__ks.use('farm:pound'));
  const busy = await ev(page, async () => { await window.__E.go(0.1); return window.__ks.nav.busy; });
  await ev(page, () => { window.__ks.stick.set(0, -0.9); return window.__E.go(0.2).then(() => { window.__ks.stick.set(0, 0); return window.__E.go(6); }); });
  s = await ev(page, () => { const k = window.__ks, p = k.player.pos; return { act: k.act?.id ?? null, pending: k.pendingAct, busy: k.nav.busy, at: [p.x, p.z] }; });
  ok('隔着溪：马上淡过去；淡着时动一动，作罢，人还在原来那一边', busy && !s.act && !s.pending && !s.busy && Math.hypot(s.at[0] - xz[0], s.at[1] - xz[1]) < 3, `busy=${busy}，挪了 ${Math.hypot(s.at[0] - xz[0], s.at[1] - xz[1]).toFixed(1)} 米`);

  // 路走不通：叫 goTo 一开口就说走不到
  await ev(page, () => window.__E.put(-10, -0.8));
  const r2 = await ev(page, async () => { const p = window.__ks.player, g = p.goTo.bind(p); p.goTo = (x, z, o) => { g(x, z, { r: o?.r }); p.stop(); o?.fail?.(); }; window.__ks.use('farm:pound'); const r = await window.__E.wait('farm:pound', 10); p.goTo = g; return r; });
  ok('路走不通：淡一淡送到跟前，照样做起来', r2.ok && r2.fades === 1, JSON.stringify(r2));
  await ev(page, () => window.__ks.exitAct()); await ev(page, () => window.__E.go(2));
  // 路走不通，这件事又没有了：说一句，不硬做
  await ev(page, () => window.__E.put(-10, -0.8));
  const r3 = await ev(page, async () => { const k = window.__ks, p = k.player, g = p.goTo.bind(p), th = k.things.find((t) => t.id === 'farm:pound'), on = th.on; p.goTo = (x, z, o) => { g(x, z, { r: o?.r }); p.stop(); th.on = () => false; o?.fail?.(); }; k.use('farm:pound'); const r = await window.__E.wait('farm:pound', 10); p.goTo = g; th.on = on; return r; });
  ok('路上这件事没有了：说一句，不硬做', !r3.ok && r3.notes.length === 1 && /舂米/.test(r3.notes[0]) && r3.fades === 0, r3.notes.join('；'));
  // 正走过去，别的事叫他停下：那件事作罢，签照样出（不会一直挂着）
  await ev(page, () => window.__E.put(-10, -0.8));
  const r4 = await ev(page, async () => { const k = window.__ks; k.use('farm:pound'); await window.__E.go(0.5); k.player.stop(); await window.__E.go(0.3); return { pending: k.pendingAct, shown: k.markers.filter((m) => m.visible).length }; });
  ok('走到一半路没了：作罢，画里的签照样出', !r4.pending && r4.shown > 0, `${r4.shown} 枚`);
  ok('没有报错', !logs.some((l) => /pageerror|出错/.test(l)), logs.filter((l) => /pageerror|出错/.test(l)).slice(0, 2).join(' | '));
  await ctx.close();
}
await b.close();
console.log(`${pass}/${all} 通过${failed.length ? `　未过：${failed.join('、')}` : ''}`);
process.exitCode = failed.length ? 1 : 0;
