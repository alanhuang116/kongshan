/**
 * 踢（avatar/kick.ts）：碰上的那一刻鞠正好贴着鞋面；不论什么时候起脚，脚的路都连着、不插进地里、最后落回原处；
 * 撑着的那只脚不归它管（它只挪踢的那一只）。
 */
import { describe, expect, it } from 'vitest';
import { DONE, FOLLOW, READY, contactFoot, kickOver, kickPose, newKickOut, shoeTop, type KickIn, type KickKind } from '../src/world/avatar/kick';
import { EARLY, LATE, LEAD, R, REACH, TOUCH_Y, WIN } from '../src/world/play/games/ball';

const M = [1, 1, 1] as const, F = [0.86, 0.92, 0.88] as const;
const kick = (o: Partial<KickIn> = {}): KickIn => ({ s: -1, kind: 'up', bx: -0.1, by: TOUCH_Y, bz: REACH, r: R, t: 0, press: -0.2, shoe: M, ...o });
const G = { x: -0.076, y: 0, z: 0 };

/** 鞠面离鞋面（鞋心线上的那一条鞋背）最近多远：负的是陷进去了 */
function gap(k: KickIn, at: { x: number; y: number; z: number; pitch: number }) {
  const c = Math.cos(at.pitch), s = Math.sin(at.pitch);
  let best = 9;
  for (let z = -0.06; z <= 0.1515; z += 0.0005) {
    const y = shoeTop(z) * k.shoe[1], zz = z * k.shoe[2];
    best = Math.min(best, Math.hypot(at.y + y * c - zz * s - k.by, at.z + y * s + zz * c - k.bz) - k.r);
  }
  return best;
}

describe('踢：碰上的那一刻', () => {
  it('鞠正好贴着鞋背（男鞋、女鞋，颠与传，高低远近都一样）', () => {
    for (const kind of ['up', 'pass'] as KickKind[]) for (const shoe of [M, F]) for (const by of [0.3, 0.34, 0.5]) for (const bz of [0.5, 0.61, 0.7]) {
      const k = kick({ kind, shoe, by, bz });
      expect(Math.abs(gap(k, contactFoot(k)))).toBeLessThan(0.0015);
      expect(contactFoot(k).x).toBe(k.bx);
    }
  });
  it('挑：脚尖贴着地上的鞠，鞋底不插进地里', () => {
    const k = kick({ kind: 'chip', by: R, bz: 0.49 }), C = contactFoot(k);
    expect(Math.abs(gap(k, C))).toBeLessThan(0.006);
    expect(C.y).toBeGreaterThan(0);
  });
  it('不论哪一刻起的脚（「正好」的两头、让出来的那一点里也算），t = 0 都在碰鞠的地方', () => {
    for (const kind of ['up', 'pass'] as KickKind[]) for (let p = -(LEAD + WIN + EARLY); p <= -(LEAD - WIN - LATE) + 1e-9; p += 0.01) {
      const k = kick({ kind, press: p }), C = contactFoot(k), o = kickPose(k, G, newKickOut());
      expect(Math.hypot(o.x - C.x, o.y - C.y, o.z - C.z)).toBeLessThan(1e-6);
      expect(o.pitch).toBeCloseTo(C.pitch, 6);
    }
  });
});

describe('踢：脚的路', () => {
  const presses = [null, -0.45, -0.41, -0.3, -0.24, -0.2, -0.11, -0.06, -0.04];
  it('一帧一帧连着（不跳）、不插进地里，最后落回原处', () => {
    for (const kind of ['up', 'pass', 'chip'] as KickKind[]) for (const press of presses) for (const s of [1, -1]) {
      const g = { x: s * 0.076, y: 0, z: 0 }, k = kick({ kind, s, bx: s * 0.1, by: kind === 'chip' ? R : TOUCH_Y, bz: kind === 'chip' ? 0.49 : REACH, press });
      let px = g.x, py = g.y, pz = g.z, first = true;
      const dt = 1 / 240;
      for (let t = -READY - 0.1; t < DONE[kind] + 0.2; t += dt) {
        const o = kickPose({ ...k, t }, g, newKickOut());
        if (first) { expect(Math.hypot(o.x - g.x, o.y - g.y, o.z - g.z)).toBeLessThan(1e-9); first = false; }
        // 起脚起得越晚抡得越快：最快也就是在剩下的那点工夫里把脚送到
        const v = Math.hypot(o.x - px, o.y - py, o.z - pz) / dt, T = press == null ? 0.3 : Math.min(0.24, -press);
        expect(v).toBeLessThan((0.75 / T) * 3.2 + 1);
        // 鞋头、鞋跟都在地面以上
        const tip = o.y - 0.15 * Math.sin(Math.max(0, o.pitch)), heel = o.y - 0.06 * Math.sin(Math.max(0, -o.pitch));
        expect(Math.min(tip, heel)).toBeGreaterThan(-1e-6);
        px = o.x; py = o.y; pz = o.z;
      }
      const end = kickPose({ ...k, t: DONE[kind] + 0.2 }, g, newKickOut());
      expect(Math.hypot(end.x - g.x, end.y - g.y, end.z - g.z)).toBeLessThan(1e-9);
      for (const key of ['px', 'py', 'pz', 'lean', 'yawP', 'yawS', 'open'] as const) expect(Math.abs(end[key])).toBeLessThan(1e-9);
      expect(kickOver(kind, DONE[kind] + 0.2)).toBe(true);
    }
  });
  it('没起脚（没按）只是备着：脚提起一点就放回去，到不了鞠那里，前襟也不掀', () => {
    const k = kick({ press: null });
    for (let t = -READY; t < 0.5; t += 0.02) {
      const o = kickPose({ ...k, t }, G, newKickOut());
      expect(o.z).toBeLessThan(0.02); expect(o.y).toBeLessThan(0.1); expect(o.open).toBe(0);
    }
  });
  it('身子差不多是直的：前后最多歪四度多一点，胯落得不多', () => {
    for (const kind of ['up', 'pass'] as KickKind[]) for (let t = -READY; t < DONE[kind]; t += 0.01) {
      const o = kickPose(kick({ kind, t }), G, newKickOut());
      expect(Math.abs(o.lean)).toBeLessThan(0.08); expect(o.py).toBeGreaterThan(-0.02);
    }
  });
  it('传比颠送得更往前，颠是往上托', () => {
    const at = (kind: KickKind) => { const k = kick({ kind, t: FOLLOW[kind] - 1e-4 }), C = contactFoot(k), o = kickPose(k, G, newKickOut()); return [o.y - C.y, o.z - C.z]; };
    const [uy, uz] = at('up'), [, pz] = at('pass');
    expect(uy).toBeGreaterThan(0.03); expect(Math.abs(uz)).toBeLessThan(0.02); expect(pz).toBeGreaterThan(0.12);
  });
});
