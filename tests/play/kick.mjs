// 蹴鞠的那一脚与那道表（src/world/avatar/kick.ts、acts/cuju.ts、styles/extra/cuju.css）：
//   一、单子上每一件衣（男女各八件，都戴着腰间的佩）各踢颠、传、挑，左右脚，起脚早、正好、晚：固定每帧 1/60 秒走一遍——
//       碰上那一帧鞋面贴着鞠面；腿不穿出布来，佩不插进布里，手不插进衣身（袖子照快走那样：站着陷进 23 毫米、快走 47、跑 200，踢不到 62）；撑着的脚不动；脚不插进地里；鞠上去时不碰着衣。没踢的人一个顶点也不变（踢完归零）。
//   二、真踢一趟：自己与陪踢的村里人（四位都轮到，孩子也在内）每一脚都是脚碰上鞠；撑着的脚不滑；踢空、没踢、早了晚了都真的起脚或放下，鞠自己落地。
//   三、表：正式界面在手机（393×714、375×548、360×640、横着）与电脑上踢一趟，逐帧看——表一直在、一样长、在同一处，「正好」那一段不动不变宽；
//       针往前总是匀的、不跳，只在碰过以后退一次；按在表上「正好」里的每一刻都算。脚下那一圈墨晕与表同时转朱。
//   四、两个人（自起中转，另加往返延迟）：两边的表一样稳；同游的那一位也是脚碰上鞠；两边踢了几脚一样；没接住两边都落地。
// 用法：KS_URL=http://localhost:3801/ node tests/play/kick.mjs [1,2,3,4]（KS_RELAY_PORT 换中转端口，默认 3845）
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { Report } from './lib.mjs';

const only = process.argv.slice(2).find((a) => /^[\d,]+$/.test(a))?.split(',') ?? ['1', '2', '3', '4'];
const R = new Report(), ROOT = join(import.meta.dirname, '..', '..');
const base = (process.env.KS_URL ?? 'http://localhost:3801/').replace(/world\.html.*$/, '');
process.env.KS_URL = base;
const { launch, open } = await import('./uikit.mjs');
const browser = await launch();
const mine = (l) => /games|avatar|kick|cuju|acts\/cuju|比试|蹴鞠/.test(l) && !/GPU stall|ReadPixels|WebSocket|ERR_CONNECTION/.test(l);

/** 页面里的一套量法：某一副身子的几块网离一点多远、脚在哪；腰间的佩插没插进布里 */
const PROBE = () => {
  const W = (fig) => { const e = fig.root.matrixWorld.elements, P = fig.loft.pos; return (o) => [e[0] * P[o] + e[4] * P[o + 1] + e[8] * P[o + 2] + e[12], e[1] * P[o] + e[5] * P[o + 1] + e[9] * P[o + 2] + e[13], e[2] * P[o] + e[6] * P[o + 1] + e[10] * P[o + 2] + e[14]]; };
  const min = (fig, off, n, p) => { const w = W(fig); let m = 9; for (let i = 0; i < n; i++) { const q = w((off + i) * 3); m = Math.min(m, Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z)); } return m; };
  const K = (window.__kp = {
    R: 0.11,
    chunk: (fig, ci, p) => { const c = fig.loft.chunks[ci]; return min(fig, c.off, c.n, p) - K.R; },
    patch: (fig, pi, p) => { const c = fig.loft.patches[pi]; return min(fig, c.off, c.rings * (c.segs + 1), p) - K.R; },
    foot: (fig, ci) => { const w = W(fig), c = fig.loft.chunks[ci]; let x = 0, y = 9, z = 0; for (let i = 0; i < c.n; i++) { const q = w((c.off + i) * 3); x += q[0]; y = Math.min(y, q[1]); z += q[2]; } return [x / c.n, y, z / c.n]; },
    orn: (fig) => {
      const L = fig.loft, P = L.pos, S = fig.segs, body = L.patches[0], w = S + 1, tris = [];
      for (let j = 2; j < body.rings - 2; j++) for (let i = 0; i < S; i++) { const a = body.off + j * w + i; tris.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); }
      const hp = fig.joints.hips.position; let worst = 0;
      for (const o of fig.orns) {
        if (o.p.slot !== 'waist') continue;
        const c = L.chunks[o.ch];
        for (let i = 0; i < c.n; i += 2) {
          const off = (c.off + i) * 3, ox = P[off], oy = P[off + 1], oz = P[off + 2];
          let dx = ox - hp.x, dz = oz - hp.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
          // 往 (dx, dy, dz) 打一条射线，穿过衣身的各处
          const ray = (rx, ry, rz) => {
            const hs = [];
            for (let k = 0; k < tris.length; k += 3) {
              const ia = tris[k] * 3, ib = tris[k + 1] * 3, ic = tris[k + 2] * 3, ax = P[ia], ay = P[ia + 1], az = P[ia + 2];
              const e1x = P[ib] - ax, e1y = P[ib + 1] - ay, e1z = P[ib + 2] - az, e2x = P[ic] - ax, e2y = P[ic + 1] - ay, e2z = P[ic + 2] - az;
              const px = ry * e2z - rz * e2y, py = rz * e2x - rx * e2z, pz = rx * e2y - ry * e2x, det = e1x * px + e1y * py + e1z * pz;
              if (Math.abs(det) < 1e-14) continue;
              const inv = 1 / det, tx = ox - ax, ty = oy - ay, tz = oz - az, u = (tx * px + ty * py + tz * pz) * inv;
              if (u < 0 || u > 1) continue;
              const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (rx * qx + ry * qy + rz * qz) * inv;
              if (v < 0 || u + v > 1) continue;
              const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
              if (t > 1e-6) hs.push(t);
            }
            return hs;
          };
          const hs = ray(dx, 0, dz);
          if (hs.length % 2 === 1) { const up = ray(0, 1, 0); worst = Math.max(worst, Math.min(...hs, ...(up.length ? up : [9]))); }
        }
      }
      return worst;
    },
  });
};

// ———————————————— 一、每一件衣 ————————————————
if (only.includes('1')) {
  console.log('\n一、每一件衣都踢一遍（固定每帧 1/60 秒）');
  const { page, logs, ctx } = await open(browser, 'world.html?s=bridge&t=10&season=spring&w=clear', { w: 300, h: 300 });
  await page.evaluate(readFileSync(join(import.meta.dirname, 'clip.js'), 'utf8'));
  await page.evaluate(PROBE);
  const list = await page.evaluate(async () => {
    const { ATTIRE } = await import('/src/data/attire.ts');
    const k = window.__ks;
    k.player.idle.on = false; k.ghost = null;
    k.player.teleport(12, 51, Math.PI / 2);
    await new Promise((r) => setTimeout(r, 500));
    k.world.stop();
    return ATTIRE.filter((a) => a.cat === 'yi').map((a) => [a.id, a.name, a.sex]);
  });
  // （KICK_YI=f-beizi,… 只看这几件）
  const yis = process.env.KICK_YI?.split(',');
  for (const [yi, name, sex] of list) {
    if (yis && !yis.includes(yi)) continue;
    const r = await page.evaluate(async ([yi, sex]) => {
      const { reachOf } = await import('/src/world/play/games/ball.ts');
      const k = window.__ks, w = k.world, K = window.__kp;
      const hats = { m: 'm-dongpo', f: 'f-gaoji' };
      k.setWear({ sex, yi, guan: hats[sex], zan: sex === 'f' ? ['buyao', 'erdang'] : [], pei: sex === 'f' ? ['jinbu', 'hebao'] : ['pei', 'nang'] }, false);
      const av = k.player.av, V3 = k.player.pos.constructor, p = k.player.pos, sc = av.look.scale, ball = new V3(), C = new V3();
      const f = [Math.sin(k.player.yaw), Math.cos(k.player.yaw)], l = [f[1], -f[0]];
      const step = (fn) => { w.time += 1 / 60; fn?.(); for (const q of w.tick) q(1 / 60, w.time); };
      av.kick(null); for (let i = 0; i < 90; i++) step();
      const out = { kicks: 0, gap: [9, -9], legs: 0, legAt: '', orn: 0, hand: 0, sleeve: 0, sleeve0: 0, slip: 0, low: 9, robe: 9, shin: 9, left: 0, robeAt: '' };
      out.sleeve0 = window.__clipProbe().sleeve.max;
      // （每只脚与它自己站着时比：地不是平的）
      const rest = { 3: K.foot(av, 3)[1], 4: K.foot(av, 4)[1] };
      let n = 0;
      for (const kind of ['up', 'pass', 'chip']) for (const side of ['L', 'R']) for (const press of kind === 'chip' ? [-0.2] : [-0.4, -0.22, -0.06]) for (const [a, b] of kind === 'chip' ? [[0.52, 0.1]] : [[0.612, 0.1], [0.585, 0.05], [0.623, 0.185]]) {
        if (kind !== 'chip' && a !== 0.612 && (press !== -0.22 || (kind === 'up') !== (side === 'R'))) continue;
        const s = side === 'L' ? 1 : -1, hy = kind === 'chip' ? K.R : 0.34;
        const ar = kind === 'chip' ? a * sc + 0.2 * (1 - sc) : reachOf(sc) + (a - 0.612) * sc;
        C.set(p.x + f[0] * ar + l[0] * s * b * sc, p.y + hy, p.z + f[1] * ar + l[1] * s * b * sc);
        const vy = kind === 'pass' ? 6.2 : 5.5, vh = kind === 'pass' ? 3.1 : 0.12;
        let t = -0.75, sup0 = null; out.kicks++;
        const me = side === 'L' ? 3 : 4, oth = side === 'L' ? 4 : 3, shin = me;
        while (t < 0.95) {
          step(() => {
            t = Math.round((t + 1 / 60) * 60) / 60;
            if (kind === 'chip' && t <= 0) ball.copy(C); else if (t <= 0) ball.set(C.x, C.y - 5.2 * t - 4.9 * t * t, C.z); else ball.set(C.x + f[0] * vh * t, C.y + vy * t - 4.9 * t * t, C.z + f[1] * vh * t);
            av.lookAt(ball);
            av.kick({ side, kind, ball: C, r: K.R, t, press, n: ++n && out.kicks });
          });
          // （穿模那几样费时，隔一帧量一回：碰上那一帧必在内）
          const fr = Math.round(t * 60);
          if (fr % 2 === 0 && t > -0.62 && t < 0.72) {
            const c = window.__clipProbe();
            out.legs += c.leg.n; if (c.leg.n && !out.legAt) out.legAt = `${kind} ${side} 起脚${press} t=${t.toFixed(2)} ${c.leg.ys.join(' ')}`;
            out.hand = Math.max(out.hand, c.hand.max); out.sleeve = Math.max(out.sleeve, c.sleeve.max);
          }
          if (fr % 4 === 0) out.orn = Math.max(out.orn, K.orn(av));
          out.low = Math.min(out.low, K.foot(av, me)[1] - rest[me]);
          if (Math.abs(t) < 1e-6) { const g = K.chunk(av, me, ball); out.gap = [Math.min(out.gap[0], g), Math.max(out.gap[1], g)]; }
          if (t >= -0.02 && t < 0.2) { const r0 = K.patch(av, 0, ball); if (r0 < out.robe) { out.robe = r0; out.robeAt = `${kind} ${side} t=${t.toFixed(2)}`; } out.shin = Math.min(out.shin, K.patch(av, shin, ball)); }
          if (t > -0.6 && t < 0.6) { const q = K.foot(av, oth); if (!sup0) sup0 = q; else out.slip = Math.max(out.slip, Math.hypot(q[0] - sup0[0], q[2] - sup0[2]), Math.abs(q[1] - sup0[1])); }
        }
        av.kick(null); for (let i = 0; i < 40; i++) step();
      }
      // 踢完归零：脚、身子那几样都是 0
      for (let i = 0; i < 60; i++) step();
      out.left = Math.max(...av.kFt[0].map(Math.abs), ...av.kFt[1].map(Math.abs), Math.abs(av.kB.px), Math.abs(av.kB.lean), av.kLift);
      av.lookAt(null);
      return out;
    }, [yi, sex]);
    const mm = (x) => (x * 1000).toFixed(1);
    const ok = r.gap[0] > -0.004 && r.gap[1] < 0.006 && r.legs === 0 && r.orn < 0.015 && r.hand < 0.006 && r.sleeve < 0.062 && r.slip < 0.004 && r.low > -0.002 && r.robe > -0.002 && r.shin > -0.004 && r.left === 0;
    R.ok(`${name}（${sex === 'f' ? '女' : '男'}）`, ok, `${r.kicks} 脚：碰上时鞋面离鞠 ${mm(r.gap[0])}…${mm(r.gap[1])} 毫米；腿穿布 ${r.legs}${r.legAt ? `（${r.legAt}）` : ''}；佩最深 ${mm(r.orn)}；手最深 ${mm(r.hand)}，袖 ${mm(r.sleeve)}（站着 ${mm(r.sleeve0)}）；撑脚动 ${mm(r.slip)}；脚底最低 ${mm(r.low)}；鞠离衣最近 ${mm(r.robe)}（${r.robeAt}）、离小腿 ${mm(r.shin)}；归零余 ${r.left}`);
  }
  R.ok('这一节没有报错', logs.filter(mine).length === 0, logs.filter(mine).slice(0, 2).join(' | '));
  await ctx.close();
}

/** 在页面里一直按着节拍踢：按在「正好」附近（dev 是偏多少秒的函数：第几脚 → 偏多少） */
const AUTO = (dev) => { let done = -1; const f = () => { const g = window.__games.cuju; if (g.phase === 'play' && g.to === g.me && g.seq !== done && !g.decided && g.t >= g.hitT - g.lead + eval(dev)(g.seq)) { done = g.seq; window.__ks.cmd('kick', 'down'); } window.__auto = requestAnimationFrame(f); }; window.__auto = requestAnimationFrame(f); };
/** 逐帧记每一脚碰上时的样子、撑着的脚挪了多少（两边的人都记） */
const WATCH = () => {
  const K = window.__kp, G = window.__games; let ball = null; window.__ks.world.scene.traverse((o) => { if (o.name === 'games:ball') ball = o; });
  const S = (window.__hits = { rows: [], slip: [] }), track = [null, null]; let seq = G.cuju.seq;
  const f = () => {
    requestAnimationFrame(f);
    const g = G.cuju, figs = G.cujuFigs?.();
    if (!figs) return;
    if (g.seq !== seq) {
      seq = g.seq;
      const fig = figs[g.by], ft = g.foot[g.by];
      if (fig && ft) { const a = ft.side === 'L' ? 3 : 4, p = ball.position; S.rows.push({ rally: g.rally, me: g.by === g.me, who: g.by === g.me ? '自己' : g.partner ?? '同游', side: ft.side, kind: ft.kind, gap: K.chunk(fig, a, p), other: K.chunk(fig, a === 3 ? 4 : 3, p), hand: Math.min(K.chunk(fig, 1, p), K.chunk(fig, 2, p)), robe: K.patch(fig, 0, p) }); }
    }
    for (const i of [0, 1]) {
      const ft = g.foot[i], fig = figs[i];
      if (!ft || !fig || !ft.press || ft.t < -0.2 || ft.t > 0.42) { if (track[i] && track[i].n > 8) S.slip.push([i === g.me ? '自己' : g.partner ?? '同游', track[i].m]); track[i] = null; continue; }
      const c = K.foot(fig, ft.side === 'L' ? 4 : 3);
      if (!track[i]) track[i] = { c, m: 0, n: 0 };
      track[i].n++; track[i].m = Math.max(track[i].m, Math.hypot(c[0] - track[i].c[0], c[2] - track[i].c[2]));
    }
  };
  requestAnimationFrame(f);
};

// ———————————————— 二、真踢 ————————————————
if (only.includes('2')) {
  console.log('\n二、真踢（四位陪踢的都轮到；自己男女各一回）');
  for (const [who, name, sex] of [['carpenter2', '小乙', 'm'], ['farmson', '二郎', 'f'], ['miller', '柱子', 'm'], ['kid2', '虎子', 'f']]) {
    const { page, logs, ctx } = await open(browser, 'world.html?s=bridge&t=10&season=spring&w=clear', { w: 700, h: 500 });
    await page.evaluate(PROBE);
    const r = await page.evaluate(async ([who, sex, auto, watch]) => {
      const k = window.__ks, G = window.__games, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      if (sex === 'f') k.setWear({ sex: 'f', yi: 'f-ruqun', guan: 'f-gaoji', zan: ['zan-yin'], pei: ['jinbu'] }, false);
      // 另外三位说成就在这里：轮到想看的那一位来陪
      const npcs = k.life.npcs, real = {};
      for (const id of ['carpenter2', 'farmson', 'miller', 'kid2']) if (npcs[id]) { real[id] = npcs[id]; npcs[id] = id === who ? { present: false, pos: real[id].pos } : { present: true, pos: { x: 12, y: 0, z: 51 } }; }
      k.player.teleport(9.6, 51, Math.PI / 2); k.enterAct('cuju', true);
      await wait(300);
      for (const id in real) npcs[id] = real[id];
      await wait(4200);
      (0, eval)(`(${watch})()`); (0, eval)(`(${auto})('(n) => ((n * 37) % 11 - 5) * 0.022')`);
      let rounds = 0;
      for (; rounds < 5 && window.__hits.rows.filter((x) => !x.me).length < 8; rounds++) {
        k.cmd(rounds ? 'again' : 'go');
        const t0 = performance.now();
        await wait(400);
        while (G.cuju.phase === 'play' && G.cuju.rally < 18 && performance.now() - t0 < 60000) await wait(60);
        if (G.cuju.phase === 'play') break;
        await wait(900);
      }
      return { partner: G.cuju.partner, rounds, ...window.__hits };
    }, [who, sex, AUTO.toString(), WATCH.toString()]);
    const hits = r.rows.filter((x) => x.kind !== 'chip'), cm = (x) => (x * 100).toFixed(1), span = (a) => (a.length ? `${cm(Math.min(...a))}…${cm(Math.max(...a))}` : '-');
    const my = hits.filter((x) => x.me).map((x) => x.gap), his = hits.filter((x) => !x.me).map((x) => x.gap);
    R.ok(`${name}陪踢，自己是${sex === 'f' ? '女' : '男'}子：每一脚都是踢的那只脚碰上鞠（差不到一厘米）`, r.partner === name && my.length >= 4 && his.length >= 4 && [...my, ...his].every((x) => Math.abs(x) < 0.01), `自己 ${my.length} 脚 ${span(my)} 厘米；${r.partner} ${his.length} 脚 ${span(his)} 厘米`);
    R.ok(`${name}：两手离鞠半米以上，衣、另一只脚都没碰着`, hits.every((x) => x.hand > 0.35 && x.robe > 0.01 && x.other > 0.2), `手 ${span(hits.map((x) => x.hand))}，衣 ${span(hits.map((x) => x.robe))}，另一只脚 ${span(hits.map((x) => x.other))} 厘米`);
    const slips = r.slip.map((x) => x[1]);
    R.ok(`${name}：撑着的脚钉在地上（不到一厘米）`, slips.length >= 8 && Math.max(...slips) < 0.01, `${slips.length} 脚，最多 ${cm(Math.max(0, ...slips))} 厘米`);
    R.ok(`${name}：左右脚都用上了`, new Set(hits.map((x) => x.side)).size === 2, hits.map((x) => x.side).join(''));
    R.ok(`${name}：没有报错`, logs.filter(mine).length === 0, logs.filter(mine).slice(0, 2).join(' | '));
    await ctx.close();
  }
  // 踢空、没踢
  const { page, ctx, logs } = await open(browser, 'world.html?s=bridge&t=10&season=spring&w=clear', { w: 700, h: 500 });
  await page.evaluate(PROBE);
  for (const [name, dev, re] of [['早了（「正好」之前）', -0.32, /早了/], ['晚了（「正好」过了）', 0.245, /晚了/], ['没按', null, /没踢/]]) {
    const r = await page.evaluate(async ([dev]) => {
      const { footY } = await import('/src/world/life/spots.ts');
      const k = window.__ks, G = window.__games, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      if (k.act) k.exitAct();
      await wait(300);
      k.player.teleport(9.6, 51, Math.PI / 2); k.enterAct('cuju', true);
      await wait(3600);
      let ball = null; k.world.scene.traverse((o) => { if (o.name === 'games:ball') ball = o; });
      k.cmd('go');
      const t0 = performance.now(); let pressed = false, end = 0, seen = { lift: 0, jump: 0, under: 0, swing: false }, last = null, lt = performance.now();
      await new Promise((res) => {
        const f = () => {
          const g = G.cuju, now = performance.now();
          if (!pressed && dev != null && g.phase === 'play' && g.to === g.me && g.seq >= 1 && g.t >= g.hitT - g.lead + dev) { pressed = true; k.cmd('kick', 'down'); }
          const ft = g.foot[g.me], fig = G.cujuFigs()[g.me];
          if (g.seq >= 1 && ft && ft.kind !== 'chip' && fig && (pressed || (dev == null && g.phase === 'play'))) { seen.lift = Math.max(seen.lift, window.__kp.foot(fig, ft.side === 'L' ? 3 : 4)[1] - k.player.pos.y); if (ft.press) seen.swing = true; }
          if (g.seq >= 1) {
            seen.under = Math.min(seen.under, ball.position.y - 0.11 - footY(ball.position.x, ball.position.z));
            if (last) { const d = Math.hypot(ball.position.x - last[0], ball.position.y - last[1], ball.position.z - last[2]), v = d / Math.max(0.004, (now - lt) / 1000); if (now - lt < 40) seen.jump = Math.max(seen.jump, v); }
            last = [ball.position.x, ball.position.y, ball.position.z];
          }
          lt = now;
          if (g.phase === 'dropped' && !end) end = now;
          if ((end && now - end > 600) || now - t0 > 12000) res(); else requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
      });
      return { ...seen, phase: G.cuju.phase, rally: G.cuju.rally, hint: k.act.state.hint ?? '', text: k.act.state.text };
    }, [dev]);
    const real = dev == null ? !r.swing && r.lift < 0.12 : r.swing && r.lift > 0.14;
    R.ok(`${name}：${dev == null ? '脚只是备着，放回去' : '真的起脚踢空'}，鞠自己落到地上（不跳、不钻进地里），说清楚了`, r.phase === 'dropped' && real && re.test(r.hint) && r.jump < 14 && r.under > -0.03, `脚抬到 ${(r.lift * 100).toFixed(0)} 厘米；鞠最快每秒 ${r.jump.toFixed(1)} 米；最低 ${(r.under * 100).toFixed(1)} 厘米；「${r.hint}」`);
  }
  R.ok('踢空、没踢：没有报错', logs.filter(mine).length === 0, logs.filter(mine).slice(0, 2).join(' | '));
  await ctx.close();
}

/** 正式界面里逐帧看表（返回每帧一行） */
const METER = async ([limit, ms, pressAt]) => {
  const k = window.__ks, G = window.__games, rows = [], t0 = performance.now(), q = (s) => document.querySelector(s);
  const rect = (e) => { if (!e) return null; const c = e.getBoundingClientRect(); return [c.left, c.top, c.width, c.height].map((x) => Math.round(x * 100) / 100); };
  let done = -1;
  await new Promise((res) => {
    const f = () => {
      const g = G.cuju;
      if (g.phase === 'play' && g.to === g.me && g.seq !== done && !g.decided && g.t >= g.hitT - g.lead + (pressAt ?? 0)) { done = g.seq; k.cmd('kick', 'down'); k.cmd('kick', 'up'); }
      const T = rect(q('.meter-track')), Z = rect(q('.meter-zone')), N = rect(q('.meter-needle')), F = rect(q('.act-foot')), H = rect(q('.act-hint')), hold = rect(q('.hold-base'));
      if (g.phase === 'play') rows.push({ seq: g.seq, mine: g.to === g.me, left: g.hitT - g.t, T, zone: T && Z ? [(Z[0] - T[0]) / T[2], Z[2] / T[2]] : null, n: T && N ? (N[0] - T[0]) / T[2] : null, F, H, hold, in: !!q('.meter.is-in'), hint: q('.act-hint')?.textContent ?? '' });
      if (performance.now() - t0 > ms || g.phase !== 'play' || g.rally >= limit) res(); else requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  return rows;
};
/** 表稳不稳：一行行看下来 */
const judgeMeter = (rows, W, H) => {
  const uniq = (a) => [...new Set(a.map((x) => JSON.stringify(x)))].map((x) => JSON.parse(x));
  const on = rows.filter((r) => r.T && r.zone && r.n != null), tracks = uniq(on.map((r) => r.T.map(Math.round))), boards = uniq(rows.filter((r) => r.F).map((r) => r.F.map(Math.round)));
  const z0 = on.map((r) => r.zone[0]), z1 = on.map((r) => r.zone[1]);
  let back = 0, badBack = 0, jump = 0; const v = [];
  for (let i = 1; i < on.length; i++) {
    const a = on[i - 1], b = on[i];
    if (a.seq !== b.seq || !b.mine || b.left > 0.88 || b.left < 0.01 || a.left > 0.89) continue;
    const dl = a.left - b.left, dn = b.n - a.n;
    if (dn < -0.003) back++;
    if (dl > 0.004) v.push(dn / dl);
    if (Math.abs(dn - dl / 0.9) > 0.02) jump++;
  }
  void badBack;
  v.sort((x, y) => x - y);
  // 一行提示不折行、不出板；板不压着大键、不出屏
  const wrap = rows.some((r) => r.H && r.F && (r.H[2] > r.F[2] + 0.5 || r.H[3] > 34));
  const hit = rows.some((r) => r.F && r.hold && r.F[0] + r.F[2] > r.hold[0] + 0.5 && r.F[0] < r.hold[0] + r.hold[2] && r.F[1] < r.hold[1] + r.hold[3] && r.F[1] + r.F[3] > r.hold[1] + 0.5);
  const out = rows.some((r) => r.F && (r.F[0] < -0.5 || r.F[0] + r.F[2] > W + 0.5 || r.F[1] + r.F[3] > H + 0.5));
  return { n: rows.length, on: on.length, tracks, boards, z0: [Math.min(...z0), Math.max(...z0)], z1: [Math.min(...z1), Math.max(...z1)], back, jump, v: v.length ? [v[Math.floor(v.length * 0.02)], v[Math.floor(v.length * 0.98)]] : [0, 0], wrap, hit, out, hints: uniq(rows.map((r) => r.hint)) };
};
const okMeter = (m) => m.n > 200 && m.on === m.n && m.tracks.length === 1 && m.boards.length === 1 && m.z0[1] - m.z0[0] < 0.004 && m.z1[1] - m.z1[0] < 0.004 && m.back === 0 && m.jump === 0 && !m.wrap && !m.hit && !m.out;
const sayMeter = (m) => `${m.n} 帧里表在 ${m.on} 帧；槽 ${JSON.stringify(m.tracks)}，板 ${JSON.stringify(m.boards)}；「正好」起 ${m.z0.map((x) => x.toFixed(3))} 宽 ${m.z1.map((x) => x.toFixed(3))}；走着时往回 ${m.back} 帧、跳 ${m.jump} 帧，每秒走 ${m.v.map((x) => x.toFixed(2))}；${m.wrap ? '提示折行 ' : ''}${m.hit ? '压着大键 ' : ''}${m.out ? '出屏 ' : ''}`;

// ———————————————— 三、表 ————————————————
if (only.includes('3')) {
  console.log('\n三、表（正式界面，逐帧）');
  // （KICK_SIZES=iphone,pc 只看这几种屏）
  for (const size of (process.env.KICK_SIZES ?? 'iphone,se,android,landscape,pc').split(',').filter(Boolean)) {
    const { page, ctx, logs } = await open(browser, '?auto&s=bridge&t=10&season=spring&w=clear', size);
    const vp = page.viewportSize();
    await page.evaluate(() => { const k = window.__ks; k.player.teleport(9.6, 51, Math.PI / 2); k.enterAct('cuju', true); });
    await page.waitForFunction(() => window.__games?.cuju?.phase === 'intro', null, { timeout: 10000 });
    await page.waitForTimeout(3500);
    // （陪踢的人一早没接住，就再来一趟，看够三百帧）
    let rows = [];
    for (let round = 0; round < 6 && rows.length < 300; round++) {
      await page.evaluate((r) => window.__ks.cmd(r ? 'again' : 'go'), round);
      await page.waitForTimeout(1200);   // 板升起来的那一下（rise 动画）不算
      rows = rows.concat(await page.evaluate(METER, [16, 26000, 0]));
      await page.waitForTimeout(900);
    }
    const m = judgeMeter(rows, vp.width, vp.height);
    R.ok(`${size} ${vp.width}×${vp.height}：表一直在、不变大小、不挪地方；「正好」不动；针匀着走不跳不退；提示一行`, okMeter(m), sayMeter(m));
    R.ok(`${size}：没有报错`, logs.filter(mine).length === 0, logs.filter(mine).slice(0, 2).join(' | '));
    await ctx.close();
  }
  // 按在表上「正好」里的每一刻都算；脚下的墨晕与表一同转朱
  const { page, ctx } = await open(browser, '?auto&s=bridge&t=10&season=spring&w=clear', 'iphone');
  const r = await page.evaluate(async () => {
    const { ZONE, SPAN, judge, needleAt } = await import('/src/world/play/games/ball.ts');
    const k = window.__ks, G = window.__games, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    k.player.teleport(9.6, 51, Math.PI / 2); k.enterAct('cuju', true);
    await wait(3600);
    // 看见针在「正好」里才按：先按 DOM 里画出来的那根针（两头各一下、当中几下）
    const marks = [0.02, 0.5, 0.98, 0.25, 0.75, 0.995, 0.005]; let i = 0; const res = [];
    for (let round = 0; round < 14 && i < marks.length; round++) {
      k.cmd(round ? 'again' : 'go');
      let done = -1; const t0 = performance.now();
      await new Promise((ok) => {
        const f = () => {
          const g = G.cuju;
          if (g.phase === 'play' && g.to === g.me && g.seq !== done && !g.decided && i < marks.length) {
            const T = document.querySelector('.meter-track')?.getBoundingClientRect(), N = document.querySelector('.meter-needle')?.getBoundingClientRect();
            if (T && N) { const v = (N.left - T.left) / T.width, at = ZONE[0] + (ZONE[1] - ZONE[0]) * marks[i]; // 针一帧走百分之二：要按在尾上的，就按在还在「正好」里的最后一帧
              if (v >= ZONE[0] && v <= ZONE[1] && (v >= at || v + 0.0187 > ZONE[1]) && g.hitT - g.t < SPAN) { done = g.seq; const red = document.querySelector('.meter').classList.contains('is-in'); k.cmd('kick', 'down'); k.cmd('kick', 'up'); res.push([marks[i], +v.toFixed(3), red, k.act.state.hint]); i++; } }
          }
          if (g.phase === 'dropped' || i >= marks.length && !g.decided || performance.now() - t0 > 30000) ok(); else requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
      });
      await wait(900);
    }
    void judge; void needleAt;
    return res;
  });
  R.ok('照着画出来的针按：在「正好」里（两头、当中）都算', r.length === 7 && r.every((x) => x[2] && !/早了|晚了|没踢/.test(x[3])), JSON.stringify(r));
  await ctx.close();
}

// ———————————————— 四、两个人 ————————————————
if (only.includes('4')) {
  console.log('\n四、两个人（自起中转；另垫一段路上的慢）');
  const PORT = Number(process.env.KS_RELAY_PORT ?? 3845);
  const relay = spawn(process.execPath, [join(ROOT, 'server', 'relay.mjs')], { cwd: ROOT, env: { ...process.env, KS_RELAY_PORT: String(PORT), KS_RELAY_PER_IP: '64' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; relay.stdout.on('data', (d) => { log += d; }); relay.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/ws/health`)).ok) break; } catch { /* 还没起来 */ } await new Promise((r) => setTimeout(r, 100)); }
  /** 夹在当中的一段：每条消息晚 ms（加一点抖动）才过去，先后不乱 */
  const slow = (port, ms) => {
    const s = new WebSocketServer({ port, host: '127.0.0.1' });
    s.on('connection', (a, req) => {
      const b = new WebSocket(`ws://127.0.0.1:${PORT}${req.url}`, { origin: req.headers.origin }), wait = [];
      const pipe = (from, to) => { let at = 0; from.on('message', (d, bin) => { at = Math.max(at, Date.now() + ms + Math.random() * ms * 0.5); setTimeout(() => { if (to.readyState === 1) to.send(d, { binary: bin }); else if (to === b && to.readyState === 0) wait.push([d, bin]); }, at - Date.now()); }); };
      b.on('open', () => { for (const [d, bin] of wait) b.send(d, { binary: bin }); });
      pipe(a, b); pipe(b, a);
      const end = () => { try { a.close(); } catch { /* */ } try { b.close(); } catch { /* */ } };
      a.on('close', end); b.on('close', end); a.on('error', end); b.on('error', end);
    });
    return s;
  };
  for (const [name, ms] of [['近（路上不慢）', 0], ['远（单程约 90–140 毫秒，往返再加中转）', 90]]) {
    const P2 = PORT + 10 + (ms ? 1 : 0), proxy = ms ? slow(P2, ms) : null, ws = `ws://127.0.0.1:${ms ? P2 : PORT}/ws`;
    const A = await open(browser, `?auto&s=bridge&t=10&season=spring&w=clear&ws=${encodeURIComponent(ws)}`, 'iphone'), B = await open(browser, `?auto&s=bridge&t=10&season=spring&w=clear&ws=${encodeURIComponent(ws)}`, 'pc');
    for (const P of [A, B]) await P.page.evaluate(PROBE);
    const on = await Promise.all([A, B].map((P) => P.page.waitForFunction(() => window.__net?.canPlay && [...window.__net.remotes.values()].some((r) => r.seen), null, { timeout: 20000 }).then(() => true, () => false)));
    await A.page.evaluate(() => { const k = window.__ks; k.player.teleport(9.6, 51, Math.PI / 2); k.enterAct('cuju', true); });
    await new Promise((r) => setTimeout(r, 900));
    await B.page.evaluate(() => { const k = window.__ks; k.player.teleport(14.4, 51, -Math.PI / 2); k.enterAct('cuju', true); });
    const inv = await A.page.waitForFunction(() => (window.__ks.act?.state?.choices ?? []).find((c) => c.id.startsWith('inv:'))?.id, null, { timeout: 15000 }).then((h) => h.jsonValue(), () => null);
    if (inv) await A.page.evaluate((id) => window.__ks.cmd(id), inv);
    const acc = await B.page.waitForFunction(() => (window.__ks.act?.state?.choices ?? []).some((c) => c.id === 'accept'), null, { timeout: 15000 }).then(() => true, () => false);
    if (acc) await B.page.evaluate(() => window.__ks.cmd('accept'));
    const both = await Promise.all([A, B].map((P) => P.page.waitForFunction(() => window.__games.cuju.match && window.__games.cuju.phase === 'play', null, { timeout: 15000 }).then(() => true, () => false)));
    R.ok(`${name}：邀、应，两边都开始`, on.every(Boolean) && !!inv && acc && both.every(Boolean), `${on} ${inv} ${acc} ${both}`);
    if (both.every(Boolean)) {
      for (const P of [A, B]) { await P.page.evaluate(`(${WATCH.toString()})()`); await P.page.evaluate(() => { window.__held = 0; const f = () => { if (window.__games.cuju?.held) window.__held++; requestAnimationFrame(f); }; f(); }); }
      await new Promise((r) => setTimeout(r, 1200));
      // 两边各自照着按；踢到二十来脚，甲不按了（落地）
      const LIM = 20;
      const [ra, rb] = await Promise.all([A, B].map((P) => P.page.evaluate(METER, [LIM, 60000, 0])));
      const va = A.page.viewportSize(), vb = B.page.viewportSize(), ma = judgeMeter(ra, va.width, va.height), mb = judgeMeter(rb, vb.width, vb.height);
      R.ok(`${name}：甲（手机）的表一直在、稳`, okMeter(ma), sayMeter(ma));
      R.ok(`${name}：乙（电脑）的表一直在、稳`, okMeter(mb), sayMeter(mb));
      await Promise.all([A, B].map((P) => P.page.waitForFunction(() => window.__games.cuju.phase === 'dropped', null, { timeout: 20000 }).catch(() => {})));
      const ga = await A.page.evaluate(() => ({ ...window.__games.cuju, hits: window.__hits, held: window.__held })), gb = await B.page.evaluate(() => ({ ...window.__games.cuju, hits: window.__hits, held: window.__held }));
      R.ok(`${name}：都停手以后，两边都落了地，踢了几脚一样`, ga.phase === 'dropped' && gb.phase === 'dropped' && ga.rally === gb.rally && ga.rally >= LIM, `${ga.phase}/${gb.phase} ${ga.rally}/${gb.rally}`);
      const cm = (x) => (x * 100).toFixed(1), span = (a) => (a.length ? `${cm(Math.min(...a))}…${cm(Math.max(...a))}` : '-');
      for (const [w, g] of [['甲', ga], ['乙', gb]]) {
        const hits = g.hits.rows.filter((x) => x.kind !== 'chip'), my = hits.filter((x) => x.me).map((x) => x.gap), his = hits.filter((x) => !x.me).map((x) => x.gap);
        R.ok(`${name}：${w}那边，自己与同游的那一位都是脚碰上鞠`, my.length >= 6 && his.length >= 6 && my.every((x) => Math.abs(x) < 0.01) && his.every((x) => x < 0.03), `自己 ${my.length} 脚 ${span(my)}；同游 ${his.length} 脚 ${span(his)} 厘米；颠着等的帧 ${g.held}`);
      }
    }
    const errs = [...A.logs, ...B.logs].filter(mine);
    R.ok(`${name}：没有报错`, errs.length === 0, errs.slice(0, 2).join(' | '));
    await A.ctx.close(); await B.ctx.close();
    proxy?.close();
  }
  relay.kill();
  void log;
}

await browser.close();
process.exit(R.done() ? 1 : 0);
