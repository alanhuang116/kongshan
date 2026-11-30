// 牛、水牛、驴的四条腿（src/world/life/fauna/hooves.ts）：
//   不管站着、走着、跑着、转弯、上下坡、停下、吃草、卧下、起来，上节、下节、蹄三件都首尾相接（2026-11-28 试玩看见牛的后腿散成三截，
//   是两节的倾角写反了）；踩着的蹄子不滑；腿根留在身子里；前腿的腕往前弯、后腿的飞节往后弯。
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Hooves, bodyMatrix, kneel } from '../src/world/life/fauna/hooves';
import { DONKEY, DONKEY_LEGS, donkeyGeo } from '../src/world/life/fauna/donkey';
import { OX_LEGS, OxTeam } from '../src/world/life/ox';
import { MOUNT, MountDonkey } from '../src/world/play/ride';
import { footY } from '../src/world/life/spots';

const FLAT = () => 0;
const out = { a: new THREE.Matrix4(), b: new THREE.Matrix4(), h: new THREE.Matrix4() };
const at = (m: THREE.Matrix4, y: number) => new THREE.Vector3(0, y, 0).applyMatrix4(m);

/** 一头牲口走一段：每一步给出身子在哪、朝哪、卧了几成；每一帧都量。返回量出来的最坏的几样 */
function run(D: typeof OX_LEGS, o: { s?: number; secs: number; dt?: number; move(t: number, dt: number, st: { x: number; z: number; yaw: number; lie: number }): void; ground?: (x: number, z: number) => number; body?: (H: Hooves, st: { x: number; z: number; yaw: number; lie: number }, B: THREE.Matrix4) => void; fold?: boolean }) {
  const s = o.s ?? 1, H = new Hooves(D, s), st = { x: 0, z: 0, yaw: 0.4, lie: 0 }, dt = o.dt ?? 1 / 60, g = o.ground ?? FLAT, B = new THREE.Matrix4();
  const w = { gap: 0, slide: 0, root: 0, off: 0, bent: Infinity, under: 0, steps: 0 };
  H.onStep = () => { w.steps++; };
  H.reset(st.x, st.z, st.yaw, g);
  const last = H.feet.map((f) => ({ x: f.x, z: f.z, up: true }));
  for (let t = 0; t < o.secs; t += dt) {
    o.move(t, dt, st);
    H.step(dt, st.x, st.z, st.yaw, g);
    if (o.body) o.body(H, st, B); else bodyMatrix(B, st.x, st.z, st.yaw, H, { lie: st.lie, drop: 0.5, tilt: 0.06 });
    const [lf, lh] = kneel(st.lie);
    const fw = new THREE.Vector3().setFromMatrixColumn(B, 2).normalize(), up = new THREE.Vector3().setFromMatrixColumn(B, 1).normalize();
    for (let i = 0; i < 4; i++) {
      const L = i < 2 ? D.front : D.hind, lie = o.fold === false ? 0 : i < 2 ? lf : lh, f = H.feet[i];
      const J = H.solve(i, B, lie, out).clone();
      const root = at(out.a, 0), knee = at(out.a, -L.a), k2 = at(out.b, 0), ankle = at(out.b, -L.b), a2 = at(out.h, 0), sole = at(out.h, -L.h);
      w.gap = Math.max(w.gap, knee.distanceTo(k2), knee.distanceTo(J), ankle.distanceTo(a2));
      // 腿根离它该在的地方多远（卧下时腿根本来就挪开一点，不算）
      if (lie < 0.01) {
        const home = new THREE.Vector3((i % 2 ? -1 : 1) * L.root[0], L.root[1], L.root[2]).applyMatrix4(B);
        w.root = Math.max(w.root, home.distanceTo(root) / s);
        // 关节弯向哪一边：前腿往前、后腿往后（沿身子前后量，离开「腿根—蹄腕」那条直线多远）
        const dir = ankle.clone().sub(root), k = knee.clone().sub(root), along = dir.clone().multiplyScalar(k.dot(dir) / dir.lengthSq());
        w.bent = Math.min(w.bent, k.sub(along).dot(fw) * L.bend);
        if (!f.up) w.off = Math.max(w.off, Math.hypot(sole.x - f.x, sole.z - f.z) / s, Math.abs(sole.y - f.y) / s);
      }
      void up;
      w.under = Math.max(w.under, g(sole.x, sole.z) - Math.min(sole.y, ankle.y, knee.y));
      // 踩着的蹄子：上一帧踩着、这一帧还踩着，就不该动
      if (!f.up && !last[i].up) w.slide = Math.max(w.slide, Math.hypot(f.x - last[i].x, f.z - last[i].z));
      last[i].x = f.x; last[i].z = f.z; last[i].up = f.up;
    }
  }
  return { w, H, st };
}
/** 照着一个走法往前挪 */
const walk = (v: (t: number) => number, turn: (t: number) => number = () => 0) => (t: number, dt: number, st: { x: number; z: number; yaw: number }) => {
  st.yaw += turn(t) * dt; st.x += Math.sin(st.yaw) * v(t) * dt; st.z += Math.cos(st.yaw) * v(t) * dt;
};
const donkeyBody = (H: Hooves, st: { x: number; z: number; yaw: number }, B: THREE.Matrix4) => {
  const base = new THREE.Matrix4().compose(new THREE.Vector3(st.x, H.ground + H.bob, st.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(H.pitch, st.yaw, H.roll, 'YXZ')), new THREE.Vector3(1, 1, 1));
  B.multiplyMatrices(base, new THREE.Matrix4().makeTranslation(0, DONKEY.D.bodyY, 0));
};

const KINDS = [
  { name: '牛', D: OX_LEGS, s: 1, gears: MOUNT.ox, body: undefined },
  { name: '水牛', D: OX_LEGS, s: 1.07, gears: MOUNT.ox, body: undefined },
  { name: '驴', D: DONKEY_LEGS, s: 1, gears: MOUNT.donkey, body: donkeyBody },
] as const;

for (const K of KINDS) {
  describe(`${K.name}的腿`, () => {
    const M = K.gears, go = (o: Omit<Parameters<typeof run>[1], 's' | 'body' | 'fold'>) => run(K.D, { s: K.s, body: K.body, fold: !K.body, ...o });
    const fine = (w: ReturnType<typeof run>['w'], root = 0.14) => {
      expect(w.gap, '三件首尾相接').toBeLessThan(1e-4);
      expect(w.slide, '踩着的蹄子不滑').toBeLessThan(1e-6);
      expect(w.root, '腿根留在身子里').toBeLessThan(root);
      expect(w.bent, '关节弯的方向对').toBeGreaterThan(-1e-3);
      expect(w.off, '蹄底就踩在记着的那一点上').toBeLessThan(0.06);
    };
    it('站着：四条腿齐整，不迈步', () => {
      const { w } = go({ secs: 3, move: () => undefined });
      fine(w, 0.06); expect(w.steps).toBe(0);
    });
    for (const [label, v] of [['慢走', M.walk], ['快走', M.brisk], ['跑', M.run], ['极慢', 0.25]] as const) {
      it(`${label}（${v} 米/秒）：接得住、不滑，步子跟得上`, () => {
        // 起步照骑着时那样渐渐快起来（一下子就到全速的在下一项里量）
        const { w, H } = go({ secs: 7, move: walk((t) => Math.min(v, t * M.acc)) });
        fine(w);
        // 四条腿各迈一回是一个来回：迈的步数与步相对得上，步相又与走过的路对得上
        const tr = v / M.acc, dist = (v * tr) / 2 + v * (7 - tr);
        expect(Math.abs(w.steps / 4 - H.phase)).toBeLessThan(1.3);
        expect(Math.abs(H.phase - dist / (K.D.stride(v / K.s) * K.s))).toBeLessThan(1.5);
        expect(H.speed).toBeCloseTo(v, 1);
      });
    }
    it('跑着忽然停、停了又跑、来回变快慢', () => {
      const { w } = go({ secs: 9, move: walk((t) => (t < 2 ? M.run : t < 4 ? 0 : t < 5 ? M.run * Math.min(1, t - 4) : t < 6.5 ? M.walk : 0)) });
      fine(w, 0.2);
    });
    it('停下以后：各回各的站处，之后不再动', () => {
      const { H, st } = go({ secs: 5, move: walk((t) => (t < 2 ? M.walk : 0)) });
      for (let i = 0; i < 4; i++) {
        const f = H.feet[i], L = i < 2 ? K.D.front : K.D.hind, lx = (i % 2 ? -1 : 1) * L.foot[0] * K.s, lz = (L.foot[1] + K.D.stance[i]) * K.s;
        const hx = st.x + lx * Math.cos(st.yaw) + lz * Math.sin(st.yaw), hz = st.z - lx * Math.sin(st.yaw) + lz * Math.cos(st.yaw);
        expect(f.up).toBe(false);
        expect(Math.hypot(f.x - hx, f.z - hz)).toBeLessThan(0.13);
      }
    });
    it('转弯、原地转身：蹄子跟着迈，不拧着滑', () => {
      fine(go({ secs: 8, move: walk(() => M.walk, (t) => Math.sin(t) * M.turn) }).w, 0.2);
      fine(go({ secs: 8, move: walk(() => M.run, () => M.turn * 0.7) }).w, 0.22);
      const spin = go({ secs: 6, move: walk(() => 0, () => M.turn) });
      fine(spin.w, 0.22); expect(spin.w.steps).toBeGreaterThan(8);
    });
    it('上坡、下坡、高低不平的地：蹄子落在地上', () => {
      for (const ground of [(x: number, z: number) => 0.22 * x + 0.1 * z, (x: number, z: number) => -0.2 * x, (x: number, z: number) => 0.06 * Math.sin(x * 2.1) + 0.05 * Math.cos(z * 1.7)]) {
        for (const v of [M.walk, M.run]) {
          const { w } = go({ secs: 6, ground, move: walk(() => v) });
          fine(w, 0.2); expect(w.under, '没陷进地里').toBeLessThan(0.05);
        }
      }
    });
    it('画面卡（一秒十帧）、很远处隔几帧摆一回，也接得住', () => {
      for (const dt of [0.1, 0.2]) { const { w } = go({ secs: 8, dt, move: walk(() => M.run, () => 0.3) }); expect(w.gap).toBeLessThan(1e-4); expect(w.bent).toBeGreaterThan(-1e-3); }
    });
    it('一下子挪到远处：四只蹄跟着过去', () => {
      const H = new Hooves(K.D, K.s);
      H.reset(0, 0, 0, FLAT); H.step(1 / 60, 40, -20, 1, FLAT);
      for (const f of H.feet) expect(Math.hypot(f.x - 40, f.z + 20)).toBeLessThan(1.2);
    });
  });
}

describe('卧下与起来', () => {
  it('先跪前腿、再落后身，起来反过来；一路三件都接着，膝不陷进地里', () => {
    for (const s of [1, 1.07]) {
      let f0 = -1, h0 = -1;
      const { w } = run(OX_LEGS, { s, secs: 8, move: (t, _dt, st) => { st.lie = t < 1 ? 0 : t < 3.3 ? (t - 1) / 2.3 : t < 5 ? 1 : Math.max(0, 1 - (t - 5) / 1.9); const [f, h] = kneel(st.lie); if (f0 < 0 && f > 0.5) f0 = t; if (h0 < 0 && h > 0.5) h0 = t; } });
      expect(w.gap).toBeLessThan(1e-4);
      expect(w.slide).toBeLessThan(1e-6);
      expect(f0).toBeLessThan(h0);
      expect(w.under, '膝、蹄不陷进地里').toBeLessThan(0.06);
    }
  });
});

describe('真做出来的几块料', () => {
  /** 一块料（已经摆好）离一点最近的顶点多远 */
  const parts = (m: { parts: { mesh: THREE.Mesh } }) => (m.parts as unknown as { pcs: Array<{ off: number; n: number; hid: boolean }>; pos: Float32Array });
  const cloud = (P: ReturnType<typeof parts>, k: number) => { const c = P.pcs[k], v: THREE.Vector3[] = []; for (let i = 0; i < c.n; i++) v.push(new THREE.Vector3(P.pos[(c.off + i) * 3], P.pos[(c.off + i) * 3 + 1], P.pos[(c.off + i) * 3 + 2])); return v; };
  /** 两块料挨得多近（最近的两个顶点）——接着的两块在关节处是套在一起的 */
  const near = (a: THREE.Vector3[], b: THREE.Vector3[]) => { let d = 1e9; for (const p of a) for (const q of b) d = Math.min(d, p.distanceTo(q)); return d; };

  for (const kind of ['ox', 'buffalo'] as const) {
    it(`${kind === 'ox' ? '黄牛' : '水牛'}：站、走、跑、吃草、卧下，每条腿的三块料都挨着，大腿挨着身子`, () => {
      const o = new OxTeam(kind), x0 = 12, z0 = 51;
      o.put(x0, z0, 0.6);
      const legs = (o as unknown as { k: { body: number; legs: Array<{ a: number; b: number; h: number }> } }).k;
      const check = (what: string) => {
        const P = parts(o), body = cloud(P, legs.body);
        for (let i = 0; i < 4; i++) {
          const L = legs.legs[i], a = cloud(P, L.a), b = cloud(P, L.b), h = cloud(P, L.h);
          for (const k of [L.a, L.b, L.h]) expect(P.pcs[k].hid, `${what}：腿没收起来`).toBe(false);
          expect(near(a, b), `${what}：第 ${i} 条腿上节与下节`).toBeLessThan(0.03);
          expect(near(b, h), `${what}：第 ${i} 条腿下节与蹄`).toBeLessThan(0.03);
          expect(near(a, body), `${what}：第 ${i} 条腿与身子`).toBeLessThan(0.16);
        }
      };
      let t = 0;
      const step = (secs: number, v: number, what: string) => { for (let i = 0; i < secs * 60; i++) { t += 1 / 60; if (v > 0) o.toward(o.x + Math.sin(o.yaw) * 50, o.z + Math.cos(o.yaw) * 50, v, 1 / 60); else o.halt(); o.update(1 / 60, t); if (i % 7 === 0) check(what); } };
      step(1, 0, '站着'); step(2, 1, '走'); step(1.5, 2.5, '跑'); step(2, 0, '停下');
      o.graze = 1; step(2, 0, '吃草'); o.graze = 0;
      o.lie = 1; step(3.2, 0, '卧下'); o.lie = 0; step(2.6, 0, '起来');
    });
  }
  it('腿是上粗下细的（先前写反了，膝上像套着喇叭口）', () => {
    const g = donkeyGeo(), half = (q: THREE.BufferGeometry, y0: number, y1: number) => { const p = q.attributes.position; let r = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) < y0 && p.getY(i) > y1) r = Math.max(r, Math.abs(p.getX(i))); return r; };
    for (const q of [g.fu, g.hu]) expect(half(q, 0.02, -0.12)).toBeGreaterThan(1.6 * half(q, -0.28, -0.33));
  });
  it('骑的驴：走、跑都摆得出来，缰与鞍在', () => {
    const m = new MountDonkey('test:donkey');
    m.q.x = 12; m.q.z = 51; m.q.yaw = 0.4;
    const L = m.q.k.legs;
    expect(L.length).toBe(12);
    for (let i = 0; i < 240; i++) {
      const v = i < 90 ? MOUNT.donkey.walk : MOUNT.donkey.run;
      m.q.x += (Math.sin(0.4) * v) / 60; m.q.z += (Math.cos(0.4) * v) / 60;
      m.place(1 / 60, i / 60, {});
      if (i % 9) continue;
      const P = parts(m);
      for (let k = 0; k < 4; k++) { expect(near(cloud(P, L[k * 3]), cloud(P, L[k * 3 + 1]))).toBeLessThan(0.02); expect(near(cloud(P, L[k * 3 + 1]), cloud(P, L[k * 3 + 2]))).toBeLessThan(0.02); }
      expect(m.seat.y - footY(m.q.x, m.q.z)).toBeGreaterThan(1.0);
    }
  });
});

describe('快慢三档', () => {
  it('跑比走快一倍多；驴比牛快', () => {
    for (const M of [MOUNT.ox, MOUNT.donkey]) { expect(M.run / M.walk).toBeGreaterThan(2); expect(M.brisk).toBeGreaterThan(M.walk * 1.3); expect(M.run).toBeGreaterThan(M.brisk * 1.3); }
    expect(MOUNT.donkey.run).toBeGreaterThan(MOUNT.ox.run);
  });
});
