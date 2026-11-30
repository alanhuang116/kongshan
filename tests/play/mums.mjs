// 浇菊：从头到尾走一遍（第八轮试玩：「每次看不到浇菊花」）。看得见、点得到、走得出来。
//   一、按「浇」：人走到行间那一丛跟前，水从瓢沿落到根上，土洇湿、一直湿着，那一丛抖一抖、润起来；
//   二、手指点哪一丛就浇哪一丛（偏出去一截也认得）；浇过的说一声；点桶、点「舀水」的签都去舀水；
//   三、浇四丛瓢就空了，键换成「舀」，回桶边蹲下舀满；按住就一丛接一丛；
//   四、十六丛浇完，走路时身子离别的花都有余地；出一块话，放下瓢从行间走出来，站得住、走得动；
//   五、浇到一半就罢、硬收（连着两回），都在圃外；过一会儿回来接着浇（土还湿着）；
//   六、五种尺寸的界面检查（uikit 的 fit）与截图（shots/flow/mums/）。
// 用法：node tests/play/mums.mjs [--only=play,ui] [--season=winter]（要开发服务器；网址 KS_URL）
import { SIZES, dir, fit, launch, open, shot } from './uikit.mjs';

const arg = (k, d = null) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const only = arg('only')?.split(',') ?? ['play', 'ui'], season = arg('season', 'winter');
let pass = 0, all = 0;
const failed = [];
const ok = (name, v, info = '') => { all++; if (v) pass++; else failed.push(name); console.log(`  ${v ? '✓' : '✗'} ${name}${info !== '' ? `　${info}` : ''}`); };
dir('mums');

/** 停了主循环，自己推（每四分之一秒画一帧）；__S.state() 是此刻的样子 */
async function drive(page) {
  await page.evaluate(() => {
    const k = window.__ks, w = k.world, p = k.player, W = window.__walk;
    w.stop();
    const S = (window.__S = {});
    S.go = async (sec, until) => { let t = 0; while (t < sec - 1e-6) { w.time += 1 / 60; for (const f of w.tick) f(1 / 60, w.time); t += 1 / 60; S.watch?.(); if (until?.()) { w.render(); return t; } if (Math.round(t * 60) % 15 === 0) { w.render(); await new Promise((r) => setTimeout(r, 0)); } } w.render(); return t; };
    S.st = () => { const s = k.act?.state ?? {}; return { act: k.act?.id ?? null, kind: s.kind, count: s.count ?? 0, hint: s.hint ?? '', hold: s.hold?.label ?? null, water: Math.round((s.meter?.v ?? -1) * 4), tags: (s.tags ?? []).map((t) => `${t.id}${t.kind === 'hot' ? '*' : ''}`), title: s.title, at: [+p.pos.x.toFixed(2), +p.pos.z.toFixed(2)], locked: p.locked, stand: W.standable(p.pos.x, p.pos.z) != null }; };
    S.pour = () => k.world.scene.getObjectByName('mums:pour');
    S.wet = () => { const m = k.world.scene.getObjectByName('mums:wet'); if (!m?.visible) return 0; const g = m.geometry, per = g.attributes.position.count / 16; let n = 0; for (let i = 0; i < 16; i++) { const a = i * per; if (Math.hypot(g.attributes.position.getX(a + 1) - g.attributes.position.getX(a), g.attributes.position.getZ(a + 1) - g.attributes.position.getZ(a)) > 0.1) n++; } return n; };
    /** 等到空下来（键上的字在、没在走也没在浇） */
    S.idle = (max = 40) => S.go(max, () => !k.act || (k.act.state.tags?.length ?? 0) > 0 || k.act.state.kind === 'read');
  });
}
const ev = (page, f, a) => page.evaluate(f, a);

const b = await launch();

if (only.includes('play')) {
  const { page, ctx, logs } = await open(b, `?auto&s=yard&t=10.9&season=${season}&w=clear&flow=0`, 'iphone', { wait: 900 });
  await drive(page);
  const clumps = await ev(page, async () => { const { mumSpots } = await import('/src/world/env/flora/field.ts'); const { SITE } = await import('/src/world/site.ts'); window.__C = mumSpots(SITE.mums); return window.__C; });
  ok('十六丛', clumps.length === 16);
  // 花在画里：冬天枝头也有残菊
  const bloom = await ev(page, (season) => { const m = window.__ks.flora.group.getObjectByName(`flora:body:${season}`); const P = m?.geometry.getAttribute('aPos'); let n = 0; if (P) for (let i = 0; i < P.count; i++) for (const c of window.__C) if (Math.hypot(P.getX(i) - c[0], P.getZ(i) - c[1]) < 0.35) { n++; break; } return n; }, season);
  if (season === 'winter' || season === 'autumn') ok('枝头有花（冬天是残菊）', bloom >= 30, `${bloom} 朵`);

  // —— 一 ——
  await ev(page, () => window.__ks.use('mums'));
  const t0 = await ev(page, () => window.__S.go(20, () => window.__ks.act?.id === 'mums'));
  await ev(page, () => window.__S.idle());
  let s = await ev(page, () => window.__S.st());
  ok('走过去就做起来；先蹲下拿瓢舀满', s.act === 'mums' && s.water === 4 && s.hold === '浇', `${t0.toFixed(1)} 秒，${JSON.stringify(s.tags)}`);
  ok('身边没浇的几丛有签，最近的那一丛添朱点', s.tags.length >= 2 && s.tags.length <= 5 && s.tags.filter((t) => t.endsWith('*')).length === 1, s.tags.join(' '));
  // 叶子此刻的样子（浇过要变）
  const leafSum = (i) => ev(page, ([i, season]) => { const c = window.__C[i]; let r = 0, sz = 0, n = 0; for (const name of [`flora:wash:${season}`, `flora:body:${season}`]) { const m = window.__ks.flora.group.getObjectByName(name); const P = m?.geometry.getAttribute('aPos'), C = m?.geometry.getAttribute('aCol'); if (!P) continue; for (let q = 0; q < P.count; q++) if (Math.hypot(P.getX(q) - c[0], P.getZ(q) - c[1]) < 0.45) { r += C.getX(q); sz += P.getW(q); n++; } } return { r: r / n, sz: sz / n, n }; }, [i, season]);
  const first = Number(s.tags.find((t) => t.endsWith('*')).slice(1, -1));
  const before = await leafSum(first);
  // 真的按一下（触摸）
  const key = await page.getByTestId('act-hold').boundingBox();
  await page.touchscreen.tap(key.x + key.width / 2, key.y + key.height / 2);
  // 按下、抬起之间隔着几帧
  await page.waitForTimeout(30);
  const tw = await ev(page, () => window.__S.go(15, () => window.__S.pour()?.visible));
  await ev(page, () => window.__S.go(0.6));
  const water = await ev(page, (i) => { const k = window.__ks, m = window.__S.pour(), g = m.geometry.attributes.position, p = k.player, c = window.__C[i]; const n = g.count - 1; const a = [g.getX(0), g.getY(0), g.getZ(0)], e = [g.getX(n), g.getY(n), g.getZ(n)]; const h = new (p.pos.constructor)(); k.player.av.joints.handR.getWorldPosition(h); const px = k.nav.project(new (p.pos.constructor)(...a), { x: 0, y: 0, visible: false, dist: 0 }), pa = { ...px }; const pe = k.nav.project(new (p.pos.constructor)(...e), { x: 0, y: 0, visible: false, dist: 0 }); return { vis: m.visible, hand: Math.hypot(a[0] - h.x, a[1] - h.y, a[2] - h.z), off: Math.hypot(e[0] - c[0], e[2] - c[1]), end: e[1] - p.pos.y, me: Math.hypot(p.pos.x - c[0], p.pos.z - c[1]), len: Math.hypot(pe.x - pa.x, pe.y - pa.y), inView: pa.visible && pe.visible && pa.x > 0 && pa.x < innerWidth && pe.y > 0 && pe.y < innerHeight }; }, first);
  ok('人走到跟前（一米二以内）', water.me < 1.25, `${water.me.toFixed(2)} 米，按下 ${tw.toFixed(1)} 秒后出水`);
  ok('水从瓢沿出来（离手一瓢之内）、落到这一丛根上', water.vis && water.hand < 0.5 && water.off < 0.15 && water.end < 0.1, `离手 ${water.hand.toFixed(2)}，落点偏 ${water.off.toFixed(2)}，离地 ${water.end.toFixed(2)}`);
  ok('这道水在画面里看得见（竖着至少四十像素）', water.inView && water.len > 40, `${water.len.toFixed(0)} 像素`);
  await shot(page, `${season}-pour`, 'mums');
  await ev(page, () => window.__S.go(6, () => window.__ks.act.state.count === 1));
  await ev(page, () => window.__S.go(2.2));
  const after = await leafSum(first);
  ok('土洇湿了一片；那一丛润起来（色深一点、精神一点）', (await ev(page, () => window.__S.wet())) === 1 && after.r < before.r * 0.97 && after.sz > before.sz * 1.02, `色 ${before.r.toFixed(3)} → ${after.r.toFixed(3)}，大小 ${before.sz.toFixed(3)} → ${after.sz.toFixed(3)}`);

  // —— 二：点花 ——
  s = await ev(page, () => window.__S.st());
  const cand = s.tags.map((t) => Number(t.replace('*', '').slice(1))).filter((i) => Number.isFinite(i));
  const proj = (i, dy = 0.35) => ev(page, ([i, dy]) => { const k = window.__ks, V = k.player.pos.constructor, c = window.__C[i]; const o = k.nav.project(new V(c[0], k.player.pos.y + dy, c[1]), { x: 0, y: 0, visible: false, dist: 0 }); return { x: o.x, y: o.y, v: o.visible }; }, [i, dy]);
  let tapped = null;
  for (const i of cand) {
    const q = await proj(i);
    if (!q.v || q.x < 24 || q.x > 369 || q.y < 120 || q.y > 520) continue;
    // 偏出去十四像素点下去，画布要接得到（不落在签、键上）
    const x = q.x + (q.x > 190 ? -14 : 14), y = q.y + 6;
    const top = await ev(page, ([x, y]) => document.elementFromPoint(x, y)?.className ?? '', [x, y]);
    if (!/ks-canvas/.test(String(top))) continue;
    await page.touchscreen.tap(x, y); await page.waitForTimeout(30);
    tapped = i; break;
  }
  if (tapped != null) {
    await ev(page, () => window.__S.go(20, () => window.__S.pour()?.visible));
    const near = await ev(page, (i) => { const p = window.__ks.player, c = window.__C[i]; return Math.hypot(p.pos.x - c[0], p.pos.z - c[1]); }, tapped);
    ok('手指点一丛（偏出去十几像素）就去浇那一丛', near < 1.45, `第 ${tapped} 丛，人离它 ${near.toFixed(2)} 米`);
  } else ok('手指点一丛（偏出去十几像素）就去浇那一丛', false, '没有一丛点得到');
  await ev(page, () => window.__S.go(8, () => window.__ks.act.state.count === 2)); await ev(page, () => window.__S.idle());
  if (tapped != null) {
    const q = await proj(tapped);
    if (q.v && q.y > 0 && q.y < 560) { await page.touchscreen.tap(q.x, q.y); await page.waitForTimeout(30); const h = (await ev(page, () => window.__S.st())).hint; ok('点浇过的：说一声「浇过了」，不再走动', /浇过了/.test(h) || (await ev(page, () => window.__S.st())).count === 2, h); }
  }
  // 点签
  s = await ev(page, () => window.__S.st());
  const tag = s.tags.find((t) => !t.endsWith('*')) ?? s.tags[0], tid = Number(tag.replace('*', '').slice(1));
  await ev(page, (id) => window.__ks.cmd('tag', id), `m${tid}`);
  await ev(page, () => window.__S.go(25, () => window.__ks.act.state.count === 3)); await ev(page, () => window.__S.idle());
  ok('点一丛的签也去浇它', (await ev(page, () => window.__S.st())).count === 3);

  // —— 三：瓢空、回去舀、按住接着浇 ——
  await ev(page, () => { window.__ks.cmd('go', 'down'); window.__ks.cmd('go', 'up'); });
  await ev(page, () => window.__S.go(25, () => window.__ks.act.state.count === 4)); await ev(page, () => window.__S.idle());
  s = await ev(page, () => window.__S.st());
  ok('浇四丛瓢就空了：键换成「舀」，桶上出「舀水」的签', s.water === 0 && s.hold === '舀' && s.tags.join() === 'pail*' && /舀/.test(s.hint), `${s.hold} ${s.tags} ${s.hint}`);
  await ev(page, () => { window.__ks.cmd('go', 'down'); window.__ks.cmd('go', 'up'); });
  let low = 9;
  await ev(page, () => window.__S.go(20, () => window.__ks.act.state.hint === '舀一瓢'));
  for (let i = 0; i < 8; i++) { await ev(page, () => window.__S.go(0.25)); low = Math.min(low, await ev(page, () => window.__ks.player.av.joints.hips.getWorldPosition(new (window.__ks.player.pos.constructor)()).y - window.__ks.player.pos.y)); }
  await ev(page, () => window.__S.idle());
  s = await ev(page, () => window.__S.st());
  ok('回到桶边蹲下舀满', s.water === 4 && low < 0.6, `蹲到胯高 ${low.toFixed(2)} 米`);
  // 走路时离别的花多近
  await ev(page, () => { window.__near = 9; const k = window.__ks, p = k.player; window.__S.watch = () => { if (p.speed < 0.2) return; for (const c of window.__C) { const d = Math.hypot(p.pos.x - c[0], p.pos.z - c[1]); if (d < window.__near) window.__near = d; } }; });
  const hold0 = Date.now();
  await ev(page, () => window.__ks.cmd('go', 'down'));
  const tAll = await ev(page, () => window.__S.go(220, () => window.__ks.act?.state.kind === 'read'));
  await ev(page, () => window.__ks.cmd('go', 'up'));
  s = await ev(page, () => window.__S.st());
  const near = await ev(page, () => { window.__S.watch = null; return window.__near; });
  ok('按住就一丛接一丛（瓢空了自己回去舀），十六丛浇完出一块话', s.kind === 'read' && /十六丛/.test(s.title ?? ''), `按住 ${tAll.toFixed(0)} 秒浇完十二丛（${((Date.now() - hold0) / 1000).toFixed(0)} 秒算完）`);
  ok('走在行间，身子离每一丛都有三十五厘米以上', near > 0.35, `最近 ${near.toFixed(2)} 米`);
  ok('十六丛的土都湿着', (await ev(page, () => window.__S.wet())) === 16);
  await ev(page, () => window.__S.go(2)); await shot(page, `${season}-done`, 'mums');
  // —— 四：放下瓢走出来 ——
  await ev(page, () => window.__ks.cmd('done'));
  const tOut = await ev(page, () => window.__S.go(12, () => !window.__ks.act));
  await ev(page, () => window.__S.go(1.5));
  s = await ev(page, () => window.__S.st());
  ok('放下瓢：从行间走出来再起身，站得住', !s.act && s.stand && !s.locked, `${tOut.toFixed(1)} 秒，站在 ${s.at}`);
  const moved = await ev(page, async () => { const k = window.__ks, p = k.player; let jump = 0, far = 0; for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const x = p.pos.x, z = p.pos.z; k.keyMove.set(a, b); await window.__S.go(0.2); jump = Math.max(jump, Math.hypot(p.pos.x - x, p.pos.z - z)); await window.__S.go(1); k.keyMove.set(0, 0); await window.__S.go(0.6); far = Math.max(far, Math.hypot(p.pos.x - x, p.pos.z - z)); } return [jump, far]; });
  ok('出来以后走得动，不会弹开', moved[0] < 0.4 && moved[1] > 0.5, `四个方向各走一步：头 0.2 秒至多 ${moved[0].toFixed(2)} 米，最远 ${moved[1].toFixed(2)} 米`);
  ok('瓢放回了桶里', await ev(page, () => { const k = window.__ks; let m = null; k.world.scene.traverse((o) => { if (o.name === 'ladle' && o.parent === k.world.scene) m = o; }); const a = k.build.anchors.mumsEdge.position; return !!m && Math.hypot(m.position.x - a.x, m.position.z - a.z) < 0.5; }));

  // —— 五：浇到一半就罢、硬收、接着浇 ——
  await ev(page, async () => { const k = window.__ks; k.enterAct('mums', true); await window.__S.idle(); });
  s = await ev(page, () => window.__S.st());
  ok('十六丛浇完以后再来：从头浇（土是干的）', s.count === 0 && (await ev(page, () => window.__S.wet())) === 0, `湿着 ${await ev(page, () => window.__S.wet())} 处`);
  for (const i of [9, 6]) { await ev(page, (i) => window.__ks.cmd('tag', `m${i}`), i); await ev(page, ([n]) => window.__S.go(30, () => window.__ks.act.state.count === n), [i === 9 ? 1 : 2]); await ev(page, () => window.__S.idle()); }
  await ev(page, () => { window.__ks.cmd('done'); window.__ks.cmd('done'); });
  await ev(page, () => window.__S.go(1.5));
  s = await ev(page, () => window.__S.st());
  ok('圃中间连按两下「罢」：马上起身，人在圃外、站得住', !s.act && s.stand, `${s.at}`);
  await ev(page, async () => { const k = window.__ks; k.enterAct('mums', true); await window.__S.idle(); });
  s = await ev(page, () => window.__S.st());
  ok('过一会儿回来：接着浇（前头两丛还湿着）', s.count === 2 && (await ev(page, () => window.__S.wet())) === 2, `十六之${s.count}，湿着 ${await ev(page, () => window.__S.wet())} 处`);
  // 正走着时硬收（界面上的「毕」、换别的事都走这一路）
  await ev(page, () => { window.__ks.cmd('tag', 'm2'); }); await ev(page, () => window.__S.go(2.6)); await ev(page, () => { window.__ks.exitAct(); }); await ev(page, () => window.__S.go(1.2));
  s = await ev(page, () => window.__S.st());
  ok('走在行间时硬收：人在圃外、站得住', !s.act && s.stand, `${s.at}`);
  ok('没有报错', logs.filter((l) => /pageerror|出错/.test(l)).length === 0, logs.filter((l) => /pageerror|出错/.test(l)).slice(0, 2).join(' | '));
  await ctx.close();
}

if (only.includes('ui')) {
  for (const size of ['iphone', { w: 393, h: 660, mobile: true, dpr: 2, name: 'wechat' }, 'se', 'landscape', 'laptop']) {
    const name = typeof size === 'string' ? size : size.name;
    const { page, ctx, logs } = await open(b, `?auto&s=yard&t=10.9&season=${season}&w=clear&flow=0`, typeof size === 'string' ? SIZES[size] : size, { wait: 900 });
    await page.evaluate(() => window.__ks.enterAct('mums', true));
    await page.waitForFunction(() => (window.__ks.act?.state.tags?.length ?? 0) > 0, null, { timeout: 20000 });
    await page.waitForTimeout(1800);
    await shot(page, `${season}-${name}-start`, 'mums');
    const a = await fit(page, `${name} 起手`, { scope: '.act, .notes' });
    await page.evaluate(() => { window.__ks.cmd('go', 'down'); window.__ks.cmd('go', 'up'); });
    await page.waitForFunction(() => window.__ks.world.scene.getObjectByName('mums:pour')?.visible, null, { timeout: 20000, polling: 30 });
    await page.waitForTimeout(700);
    await shot(page, `${season}-${name}-pour`, 'mums');
    const c = await fit(page, `${name} 浇着`, { scope: '.act, .notes' });
    ok(`${name}：起手、浇着时界面没有出界、压着、太小的键`, a.length + c.length === 0, `${a.length + c.length} 条`);
    const errs = logs.filter((l) => /pageerror/.test(l));
    if (errs.length) ok(`${name}：没有报错`, false, errs[0]);
    await ctx.close();
  }
}
await b.close();
console.log(`${pass}/${all} 通过${failed.length ? `　未过：${failed.join('、')}` : ''}`);
process.exitCode = failed.length ? 1 : 0;
