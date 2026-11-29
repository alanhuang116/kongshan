// 骑牛、骑驴（正式界面，真的按键、真的手指）：
//   棚边 —— 牛在棚里时，绕着棚从一圈起点走到跟前，亮着的该是「骑牛」（紧挨着村里人的那一处除外），签点得到；
//           从南、北、东三面真按 E / 点那方印，点牛身上，点签，都要骑得上去。（2026-11-28 试玩：「牛在牛棚里，互动特别难触发」——那时一圈十处没有一处亮「骑牛」）
//   快慢 —— 按住 Shift、点一下 Shift（一直跑，再点一下慢下来）、手机上点「疾」，都要比走快一倍以上。（「按了 shift 没有加速效果」）
//   遮挡 —— 手机上骑着的时候，「疾」与摇杆都点得到（那块面板先前正好压在「疾」上）。
// 用法：KS_URL=http://localhost:3811/ node tests/play/ride.mjs [shed | speed | cover] [desk | iphone]
import { launch, open, shot } from './uikit.mjs';
import { Report } from './lib.mjs';

const args = process.argv.slice(2);
const part = ['shed', 'speed', 'cover'].find((a) => args.includes(a)) ?? null, only = ['desk', 'iphone'].find((a) => args.includes(a)) ?? null;
const want = (p) => !part || part === p, sizes = only ? [only] : ['desk', 'iphone'];
const R = new Report(), b = await launch();
const Q = '?auto=1&s=village&t=10&season=winter&w=clear&ws=0';
const ready = (page) => page.waitForFunction(() => window.__ready === true && !!window.__ks?.life?.fauna, null, { timeout: 120000 });
const errs = (logs) => logs.filter((l) => /pageerror|ride|骑|hooves|acts\/|play\//.test(l) && !/GPU stall|ReadPixels|WebSocket/.test(l));

/** 从牛的 a 那一边七米外推着摇杆朝它走，走到走不动为止；返回到了哪、亮着的是哪件事、两枚签在不在 */
const approach = (page, a) => page.evaluate(async (a) => {
  const k = window.__ks, o = k.life.fauna.ox, wait = (ms) => new Promise((r) => setTimeout(r, ms)), W = window.__walk;
  let sx = 0, sz = 0, found = false;
  for (let d = 7; d < 12 && !found; d += 0.4) { sx = o.x + Math.sin(a) * d; sz = o.z + Math.cos(a) * d; found = W.standable(sx, sz) != null; }
  if (!found) return { skip: true };
  k.player.teleport(sx, sz, Math.atan2(o.x - sx, o.z - sz)); k.nav.snapBehind(); await wait(400);
  const t0 = performance.now();
  while (performance.now() - t0 < 5200) {
    const p = k.player.pos, yaw = k.nav.camYaw, dx = o.x - p.x, dz = o.z - p.z, l = Math.hypot(dx, dz) || 1, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    k.stick.set((dx * rx + dz * rz) / l, (dx * fx + dz * fz) / l).clampLength(0, 0.8); await wait(30);
  }
  k.stick.set(0, 0); await wait(900);
  const el = document.querySelector('[data-testid="mk-ox"]'), cs = el && getComputedStyle(el);
  return { d: +Math.hypot(k.player.pos.x - o.x, k.player.pos.z - o.z).toFixed(2), near: k.near?.id ?? null, tag: !!cs && cs.pointerEvents === 'auto' && Number(cs.opacity) > 0.1 };
}, a);
const state = (page) => page.evaluate(() => ({ act: window.__ks.act?.id ?? null, phase: window.__games?.['ride:ox']?.phase ?? null, pose: window.__ks.player.av.pose }));

if (want('shed')) for (const size of sizes) {
  const touch = size !== 'desk';
  {
    const { page, ctx, logs } = await open(b, Q, size, { wait: 2000 });
    await ready(page);
    const rows = [];
    for (let i = 0; i < 12; i++) { const r = await approach(page, (i / 12) * Math.PI * 2); if (!r.skip && r.d < 4) rows.push({ ...r, a: i * 30 }); }
    const lit = rows.filter((r) => r.near === 'ox'), folk = rows.filter((r) => /^talk:/.test(r.near ?? ''));
    await shot(page, `shed-${size}`, 'ride');
    R.ok(`${size}：绕着牛棚走到跟前的，都亮着「骑牛」（紧挨着村里人的除外）`, rows.length >= 6 && lit.length >= rows.length - folk.length && lit.length >= 5, `走到棚边 ${rows.length} 处：骑牛 ${lit.length}、村里人 ${folk.length}；${rows.filter((r) => r.near !== 'ox').map((r) => `${r.a}°→${r.near}`).join(' ')}`);
    R.ok(`${size}：这些地方「骑牛」的签都点得到`, rows.length > 0 && rows.filter((r) => r.tag).length >= rows.length - 1, `${rows.filter((r) => r.tag).length}/${rows.length}`);
    R.ok(`${size}：没有报错`, errs(logs).length === 0, errs(logs).slice(0, 2).join(' | '));
    await ctx.close();
  }
  const ways = [
    ['从南边按键', 0, async (p) => (touch ? p.locator('[data-testid="act-key"]').tap({ timeout: 4000 }) : p.keyboard.press('e'))],
    ['从北边按键', 180, async (p) => (touch ? p.locator('[data-testid="act-key"]').tap({ timeout: 4000 }) : p.keyboard.press('e'))],
    ['从东边按键', 90, async (p) => (touch ? p.locator('[data-testid="act-key"]').tap({ timeout: 4000 }) : p.keyboard.press('e'))],
    ['点在牛身上', 0, async (p) => {
      const at = await p.evaluate(() => { const k = window.__ks, o = k.life.fauna.ox, V = k.world.camera.position.constructor, out = { x: 0, y: 0, visible: false, dist: 0 }; k.nav.project(new V(o.x, (window.__walk.groundAt(o.x, o.z) ?? 0) + 0.95, o.z), out); return out; });
      return touch ? p.touchscreen.tap(at.x, at.y) : p.mouse.click(at.x, at.y);
    }],
    ['点那枚签', 0, async (p) => (touch ? p.locator('[data-testid="mk-ox"]').tap({ timeout: 5000 }) : p.locator('[data-testid="mk-ox"]').click({ timeout: 5000 }))],
  ];
  for (const [name, deg, go] of ways) {
    const { page, ctx, logs } = await open(b, Q, size, { wait: 2000 });
    await ready(page);
    await approach(page, (deg / 180) * Math.PI);
    const t0 = Date.now();
    let err = '';
    try { await go(page); } catch (e) { err = String(e.message).split('\n')[0]; }
    const ok = !err && await page.waitForFunction(() => window.__games?.['ride:ox']?.phase === 'ride', null, { timeout: 25000 }).then(() => true).catch(() => false);
    const st = await state(page);
    R.ok(`${size}：${name}，骑上了`, ok && st.act === 'ox' && st.pose === 'bench', err || (ok ? `${((Date.now() - t0) / 1000).toFixed(1)} 秒` : JSON.stringify(st)));
    if (errs(logs).length) R.ok(`${size}：${name} 没有报错`, false, errs(logs)[0]);
    await ctx.close();
  }
}

if (want('speed')) for (const size of sizes) for (const kind of ['ox', 'donkey']) {
  const touch = size !== 'desk';
  const { page, ctx, logs } = await open(b, Q, size, { wait: 2000 });
  await ready(page);
  await page.evaluate(async (kind) => { const k = window.__ks, wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !k.acts[kind].on(); i++) await wait(150); k.player.teleport(k.acts[kind].spot.x, k.acts[kind].spot.z, 0); k.nav.snapBehind(); k.enterAct(kind, true); }, kind);
  const on = await page.waitForFunction((kind) => window.__games?.[`ride:${kind}`]?.phase === 'ride', kind, { timeout: 60000 }).then(() => true).catch(() => false);
  if (!on) { R.ok(`${size}·${kind}：骑上了`, false); await ctx.close(); continue; }
  await page.waitForTimeout(500);
  const hint = await page.evaluate(() => String(window.__ks.act?.state?.hint ?? ''));
  R.ok(`${size}·${kind}：提示说的是这台设备上怎么跑`, touch ? /疾/.test(hint) && !/Shift/.test(hint) : /Shift/.test(hint), hint);
  const start = kind === 'ox' ? [52, 16] : [104, 30];
  /** 回到起点、朝着最空旷的那一边，照 down 的走法走，量后来那一秒多有多快 */
  const gauge = async (down, up) => {
    await page.evaluate(async ([kind, st]) => {
      const k = window.__ks, G = () => window.__games[`ride:${kind}`], wait = (ms) => new Promise((r) => setTimeout(r, ms)), W = window.__walk;
      k.cmd('goto', st);
      for (let i = 0; i < 200; i++) { await wait(150); if (Math.hypot(G().x - st[0], G().z - st[1]) < 1.2 && G().v < 0.4) break; }
      let best = 0, bl = -1;
      for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; let l = 0; for (; l < 26; l += 0.5) if (W.standable(G().x + Math.sin(a) * l, G().z + Math.cos(a) * l, 'ground', 0.9) == null) break; if (l > bl) { bl = l; best = a; } }
      k.cmd('goto', [G().x + Math.sin(best) * 1.8, G().z + Math.cos(best) * 1.8]); await wait(3000);
      for (let i = 0; i < 40 && G().v > 0.03; i++) await wait(100);
      k.nav.yaw = best + Math.PI;
    }, [kind, start]);
    await down();
    const v = await page.evaluate(async (kind) => {
      const G = () => window.__games[`ride:${kind}`], wait = (ms) => new Promise((r) => setTimeout(r, ms));
      await wait(2600);
      const t0 = performance.now(); let d = 0, px = G().x, pz = G().z;
      while (performance.now() - t0 < 1500) { await wait(30); d += Math.hypot(G().x - px, G().z - pz); px = G().x; pz = G().z; }
      return +(d / ((performance.now() - t0) / 1000)).toFixed(2);
    }, kind);
    await up(); await page.waitForTimeout(250);
    return v;
  };
  if (!touch) {
    const W = [() => page.keyboard.down('w'), () => page.keyboard.up('w')];
    const tapShift = async () => { await page.keyboard.press('Shift', { delay: 60 }); await page.waitForTimeout(120); };
    const walk = await gauge(...W);
    const hold = await gauge(async () => { await page.keyboard.down('Shift'); await W[0](); }, async () => { await W[1](); await page.keyboard.up('Shift'); });
    await tapShift(); const lock = await gauge(...W);
    await tapShift(); const off = await gauge(...W);
    const says = `走 ${walk}　按住 Shift ${hold}　点一下 Shift ${lock}　再点一下 ${off}（米/秒）`;
    R.ok(`${size}·${kind}：按住 Shift 比走快一倍多`, hold > walk * 2, says);
    R.ok(`${size}·${kind}：点一下 Shift 一直跑，再点一下慢下来`, lock > walk * 2 && off < walk * 1.2, says);
  } else {
    const cdp = await ctx.newCDPSession(page), box = await page.locator('[data-testid="stick"]').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2, rr = box.width / 2;
    const push = (f) => async () => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy - rr * f, id: 1 }] }); };
    const lift = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const run = () => page.locator('[data-testid="run-key"]').tap({ timeout: 4000 }).then(() => '').catch((e) => String(e.message).split('\n')[0]);
    const walk = await gauge(push(0.7), lift), full = await gauge(push(1.05), lift);
    const err = await run();
    const r1 = await gauge(push(0.7), lift), r2 = await gauge(push(1.05), lift);
    await run();
    const off = await gauge(push(0.7), lift);
    const says = `推七成 ${walk}　推到头 ${full}　点「疾」推七成 ${r1}　推到头 ${r2}　再点「疾」推七成 ${off}（米/秒）${err}`;
    R.ok(`${size}·${kind}：点「疾」比不点快得多（推到头也还快一半）`, !err && r1 > walk * 2 && r2 > full * 1.5 && off < walk * 1.2, says);
  }
  R.ok(`${size}·${kind}：没有报错`, errs(logs).length === 0, errs(logs).slice(0, 2).join(' | '));
  await ctx.close();
}

if (want('cover')) for (const size of ['iphone', 'se', 'android', 'landscape', 'iphoneApp']) for (const kind of ['ox', 'donkey']) {
  const { page, ctx, logs } = await open(b, Q, size, { wait: 2000 });
  await ready(page);
  await page.evaluate(async (kind) => { const k = window.__ks, wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !k.acts[kind].on(); i++) await wait(150); k.player.teleport(k.acts[kind].spot.x, k.acts[kind].spot.z, 0); k.nav.snapBehind(); k.enterAct(kind, true); }, kind);
  await page.waitForFunction((kind) => window.__games?.[`ride:${kind}`]?.phase === 'ride', kind, { timeout: 60000 }).catch(() => undefined);
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const hit = (sel) => { const e = document.querySelector(sel); if (!e) return '没有'; const q = e.getBoundingClientRect(); for (const [fx, fy] of [[0.5, 0.5], [0.2, 0.5], [0.8, 0.5], [0.5, 0.2], [0.5, 0.8]]) { const t = document.elementFromPoint(q.left + q.width * fx, q.top + q.height * fy); if (!(t && (t === e || e.contains(t)))) return `被 ${t?.dataset?.testid ?? t?.className ?? '别的'} 挡着`; } return ''; };
    const out = [...document.querySelectorAll('.act .panel, .act .panel button, .run-key, .stick')].filter((e) => { const q = e.getBoundingClientRect(); return q.left < -1 || q.top < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1; }).map((e) => e.dataset.testid ?? e.className);
    return { run: hit('[data-testid="run-key"]'), stick: hit('[data-testid="stick"]'), out };
  });
  await shot(page, `cover-${size}-${kind}`, 'ride');
  R.ok(`${size}·${kind}：「疾」、摇杆都点得到，没有出界`, !r.run && !r.stick && r.out.length === 0, `疾 ${r.run || '好'}　摇杆 ${r.stick || '好'}${r.out.length ? `　出界 ${r.out.join(' ')}` : ''}`);
  if (errs(logs).length) R.ok(`${size}·${kind}：没有报错`, false, errs(logs)[0]);
  await ctx.close();
}

await b.close();
process.exit(R.done() ? 1 : 0);
