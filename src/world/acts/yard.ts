/**
 * 院里院外的几件事：
 *   浇菊 —— 拿葫芦瓢从桶里舀水，走进菊圃的行间，一丛一丛地浇。十六丛（一分为二、二分为四……到十六）。
 *           按「浇」走过去浇最近的一丛（按住就一丛接一丛），点哪一丛（或它的签）就浇哪一丛；一瓢水浇四丛就空了，按「舀」回桶边再舀。
 *           镜头在人的右手边近处：水从瓢沿落到根上，土洇湿一片（这一回里一直湿着），那一丛抖一抖、精神起来。
 *   小车 —— 柴门外草棚下那辆小车。站在车旁，手搭在车帮上（邵雍出门坐的就是这样一辆小车）。
 *   讨茶 —— 路边茶亭里的茶瓮，谁渴了谁喝。
 */
import * as THREE from 'three';
import type { Anlewo } from '../Anlewo';
import { SITE, YARD_Y } from '../site';
import { wash } from '../ink/ink';
import { groundAt } from '../walk';
import { farmOf } from '../farm';
import { Cam, Press, base as actBase, dirL, ease, lerp, loc } from '../farm/actkit';
import { ladle } from '../farm/props';
import { mumLanes, mumSpots } from '../env/flora/field';
import { inkGeo, onFrame } from '../play/kit';
import type { Act } from './types';
import { hold } from './util';
import { anchor, before, part, POEMS, poemOf, sayingFor, shot, sitDown, V } from './lib';

type St = Record<string, unknown>;
function base(k: Anlewo) {
  const state: St = {};
  const set = (p: St) => { for (const key of Object.keys(state)) delete state[key]; Object.assign(state, p); k.emitAct(); };
  return { state, set };
}

// —— 浇菊 ——
/** 一瓢水浇几丛 */
const SCOOP = 4;
/** 浇一丛的几拍（秒）：把瓢送过去、倾瓢、水流着、收回来；水头从瓢沿落到土里要多久 */
const RAISE = 0.45, TILT = 0.35, FLOW = 1.2, BACK = 0.5, FALL = 0.22;
/** 水从这一刻离开瓢沿、到这一刻断流 */
const OUT0 = RAISE + 0.2, OUT1 = RAISE + TILT + FLOW;

/** 舀水时人离桶心多远 */
const DIP_D = 0.6;
/** 圃里干土画出来的颜色（湿痕最外一圈用它，接得上） */
const DRY: [number, number, number] = [0.722, 0.64, 0.53];

/** 瓢里倒出来的一道水：顺着一条抛物线的细管，每帧改它的点（水头先落下去，末了水尾离开瓢沿） */
class Pour {
  mesh: THREE.Mesh;
  private pos: THREE.BufferAttribute; private nor: THREE.BufferAttribute;
  private static N = 18; private static S = 6;
  constructor(k: Anlewo) {
    const { N, S } = Pour, n = (N + 1) * S, g = new THREE.BufferGeometry(), idx: number[] = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor);
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) { const a = i * S + j, b = i * S + ((j + 1) % S); idx.push(a, b, a + S, b, b + S, a + S); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, wash({ pig: [0.72, 0.83, 0.91], dens: 0.95, body: 1, shade: 1.15, line: 0.6, snow: 0, side: THREE.DoubleSide }));
    this.mesh.name = 'mums:pour'; this.mesh.frustumCulled = false; this.mesh.visible = false;
    k.world.scene.add(this.mesh);
  }
  /** a 瓢沿、b 落到土里的那一点；露出从 u0 到 u1 的那一截（0 瓢沿、1 落地） */
  set(a: THREE.Vector3, b: THREE.Vector3, u0: number, u1: number, t: number) {
    if (u1 - u0 < 0.02) { this.mesh.visible = false; return; }
    const { N, S } = Pour, dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y, l = Math.hypot(dx, dz) || 1e-4, sx = -dz / l, sz = dx / l;
    for (let i = 0; i <= N; i++) {
      const u = u0 + ((u1 - u0) * i) / N;
      // 竖着：先平平地出去，越落越快
      const x = a.x + dx * u, z = a.z + dz * u, y = a.y + dy * (0.16 * u + 0.84 * u * u);
      let tx = dx, ty = dy * (0.16 + 1.68 * u), tz = dz;
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      // 侧向是水平的（这条线总在一个竖的面里，不会拧）；另一向是切向与侧向的叉积
      const ox = ty * sz, oy = tz * sx - tx * sz, oz = -ty * sx;
      const end = Math.min(1, Math.min(u - u0, u1 - u) / 0.07 + 0.25);
      const r = (0.021 - 0.009 * u) * end * (1 + 0.16 * Math.sin(u * 23 - t * 27) + 0.08 * Math.sin(u * 41 - t * 39));
      for (let j = 0; j < S; j++) {
        const an = (j / S) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), q = i * S + j;
        const nx = sx * c + ox * s, ny = oy * s, nz = sz * c + oz * s;
        this.pos.setXYZ(q, x + nx * r, y + ny * r, z + nz * r); this.nor.setXYZ(q, nx, ny, nz);
      }
    }
    this.pos.needsUpdate = true; this.nor.needsUpdate = true;
    this.mesh.visible = true;
  }
}

/** 浇过的土：十六块湿痕并成一张网，各自从当中洇开；干了再缩回去。当中深，往外一圈浅一圈，最外一圈就是干土的颜色（看不出边） */
class WetSoil {
  mesh: THREE.Mesh;
  private pos: THREE.BufferAttribute;
  private base: Float32Array;
  /** 各丛洇开了几成 */ k = new Float32Array(16);
  private static N = 40; private static RINGS: Array<[number, [number, number, number]]> = [[0.2, [0.575, 0.48, 0.392]], [0.35, [0.6, 0.51, 0.415]], [0.45, [0.665, 0.58, 0.475]], [0.54, DRY]];
  constructor(world: Anlewo, private at: THREE.Vector3[]) {
    const { N, RINGS } = WetSoil, per = 1 + N * RINGS.length, n = at.length * per, idx: number[] = [], col = new Float32Array(n * 3), up = new Float32Array(n * 3);
    this.base = new Float32Array(n * 3);
    const tone = (q: number, c: [number, number, number]) => { col[q * 3] = c[0]; col[q * 3 + 1] = c[1]; col[q * 3 + 2] = c[2]; up[q * 3 + 1] = 1; };
    at.forEach((c, i) => {
      const o = i * per;
      tone(o, [0.565, 0.47, 0.385]);
      for (let j = 0; j < N; j++) {
        const a = (j / N) * Math.PI * 2, w = 1 + 0.1 * Math.sin(a * 2 + i * 1.7) + 0.07 * Math.sin(a * 3 + i * 2.9) + 0.035 * Math.sin(a * 5 + i);
        const j1 = (j + 1) % N;
        idx.push(o, o + 1 + j1, o + 1 + j);
        RINGS.forEach(([rr, tn], ring) => {
          const q = o + 1 + ring * N + j, r = rr * (1 + (w - 1) * (0.5 + 0.17 * ring)), x = Math.cos(a) * r, z = Math.sin(a) * r;
          this.base[q * 3] = x; this.base[q * 3 + 1] = (groundAt(c.x + x, c.z + z) ?? c.y) - c.y; this.base[q * 3 + 2] = z;
          tone(q, tn);
          if (ring > 0) { const p0 = o + 1 + (ring - 1) * N; idx.push(p0 + j, p0 + j1, q, p0 + j1, o + 1 + ring * N + j1, q); }
        });
      }
    });
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    g.setAttribute('position', this.pos); g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, wash({ pig: [1, 1, 1], dens: 1.0, shade: 1.15, grain: 1.2, line: 0, snow: 0.25 }));
    this.mesh.name = 'mums:wet'; this.mesh.frustumCulled = false; this.mesh.visible = false;
    world.world.scene.add(this.mesh);
    this.draw();
  }
  draw() {
    const per = 1 + WetSoil.N * WetSoil.RINGS.length;
    let any = false;
    this.at.forEach((c, i) => {
      const s = this.k[i];
      if (s > 0.001) any = true;
      for (let q = i * per; q < (i + 1) * per; q++) this.pos.setXYZ(q, c.x + this.base[q * 3] * s, c.y + 0.012 + this.base[q * 3 + 1] * s, c.z + this.base[q * 3 + 2] * s);
    });
    this.pos.needsUpdate = true;
    this.mesh.visible = any;
  }
}

/** 一丛菊的笔（草木那边画的那几笔里，落在这一丛上的）：浇着的时候抖、压弯，浇过了叶色润一点、精神一点 */
interface Leaf { P: THREE.InstancedBufferAttribute; C: THREE.InstancedBufferAttribute; i: number; p: [number, number, number, number]; c: [number, number, number, number]; h: number; ph: number }

type Phase = 'idle' | 'walk' | 'pour' | 'dip' | 'leave' | 'done';

function mums(k: Anlewo): Act | null {
  const edge = anchor(k, 'mumsEdge');
  if (!edge) return null;
  const { state, set, put } = actBase(k);
  const M = SITE.mums, gourd = part(k, 'gourd');
  const pailAt = edge.position.clone().setY(YARD_Y);
  // 十六丛：与草木那边种的一丛不差（i = 列 × 4 + 行；列自西往东，行自北往南）
  const clumps = mumSpots(M).map(([x, z]) => V(x, groundAt(x, z) ?? YARD_Y, z));
  const lanes = mumLanes(M);
  // —— 行间怎么走 ——
  /** 圃外的几条线：北边（浇头一行站在这里，够得着，不进圃）、东边、西边 */
  const NORTH = M.z0 - 0.42, XE = M.x1 + 0.95, XW = M.x0 - 0.7;
  const laneZ = (b: number, x: number) => (b === 0 ? NORTH : lanes[b - 1].z(x));
  /** 人在哪：lane 是第几道（−1 在圃外东边） */
  interface At { lane: number; x: number; z: number }
  const standOf = (i: number): At => { const b = i & 3, x = clumps[i].x; return { lane: b, x, z: laneZ(b, x) }; };
  const COLS = [0, 1, 2, 3].map((a) => (clumps[a * 4].x + clumps[a * 4 + 1].x + clumps[a * 4 + 2].x + clumps[a * 4 + 3].x) / 4);
  type Pts = Array<[number, number]>;
  /** 沿第 b 道从 x0 走到 x1 中间的几个点（行间略有起伏，照着走才不蹭着花） */
  const along = (b: number, x0: number, x1: number): Pts => {
    if (b <= 0) return [];
    const xs = COLS.filter((x) => x > Math.min(x0, x1) + 0.15 && x < Math.max(x0, x1) - 0.15);
    if (x1 < x0) xs.reverse();
    return xs.map((x) => [x, laneZ(b, x)]);
  };
  const lenOf = (a: At, pts: Pts) => { let s = 0, x = a.x, z = a.z; for (const [px, pz] of pts) { s += Math.hypot(px - x, pz - z); x = px; z = pz; } return s; };
  /** 从 a 走到 b：同一道直走；不同道从圃的东头、西头绕，或从两列之间宽一点的空当横过去，哪条近走哪条 */
  const route = (a: At, b: At): Pts => {
    if (a.lane >= 0 && a.lane === b.lane) return [...along(a.lane, a.x, b.x), [b.x, b.z]];
    const side = (X: number): Pts => [
      ...(a.lane >= 0 ? [...along(a.lane, a.x, X), [X, laneZ(a.lane, X)] as [number, number]] : []),
      ...(b.lane >= 0 ? [[X, laneZ(b.lane, X)] as [number, number], ...along(b.lane, X, b.x)] : []),
      [b.x, b.z],
    ];
    const ways: Pts[] = [side(XE)];
    if (a.lane >= 0 && b.lane >= 0) {
      ways.push(side(XW));
      if (a.lane >= 1 && b.lane >= 1) for (let g = 0; g < 3; g++) {
        const lo = Math.min(a.lane, b.lane), hi = Math.max(a.lane, b.lane), cross: Pts = [];
        let wide = true;
        for (let r = lo; r < hi; r++) { const p = clumps[g * 4 + r], q = clumps[(g + 1) * 4 + r]; if (q.x - p.x < 1.2) wide = false; cross.push([(p.x + q.x) / 2, (p.z + q.z) / 2]); }
        if (!wide) continue;
        if (b.lane < a.lane) cross.reverse();
        const x0 = cross[0][0], x1 = cross[cross.length - 1][0];
        ways.push([...along(a.lane, a.x, x0), [x0, laneZ(a.lane, x0)], ...cross, [x1, laneZ(b.lane, x1)], ...along(b.lane, x1, b.x), [b.x, b.z]]);
      }
    }
    return ways.sort((p, q) => lenOf(a, p) - lenOf(a, q))[0];
  };

  // —— 瓢、水、湿土、花 ——
  const gourdL = ladle();
  {
    // 搭在桶沿上：瓢头在桶心的水里，柄朝东南（人来拿的这一边）斜搁在沿上，口朝上
    const y = new THREE.Vector3(-0.58, -0.57, -0.58).normalize(), z = new THREE.Vector3(0, 1, 0).addScaledVector(y, -y.y).normalize(), x = new THREE.Vector3().crossVectors(y, z);
    gourdL.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    gourdL.position.copy(pailAt).add(V(0.015, 0.222, 0.015)).addScaledVector(y, -0.27);
    k.world.scene.add(gourdL);
    if (gourd) gourd.visible = false;
  }
  const pool = new THREE.Mesh(inkGeo(new THREE.CircleGeometry(0.076, 16), [0.62, 0.74, 0.83]), wash({ pig: [1, 1, 1], dens: 1, body: 0.6, shade: 1.1, line: 0.4, snow: 0 }));
  pool.position.set(0, 0.27, -0.014); pool.visible = false; gourdL.add(pool);
  let pour: Pour | null = null, wet: WetSoil | null = null;
  const leaves: Leaf[][] = clumps.map(() => []);
  /** 各丛：浇着的时候抖得多厉害、被水压下去几成；浇过以后润了几成；画过没有（没变化就不改笔） */
  const shake = new Float32Array(16), press = new Float32Array(16), fresh = new Float32Array(16), drawn = new Float32Array(16).fill(-1);
  const gather = () => {
    relax(true);
    for (const l of leaves) l.length = 0;
    for (const name of [`flora:wash:${k.season}`, `flora:body:${k.season}`]) {
      const m = k.flora?.group.getObjectByName(name) as THREE.Mesh | undefined;
      const P = m?.geometry.getAttribute('aPos') as THREE.InstancedBufferAttribute | undefined, C = m?.geometry.getAttribute('aCol') as THREE.InstancedBufferAttribute | undefined;
      if (!P || !C) continue;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), z = P.getZ(i);
        if (x < M.x0 - 0.4 || x > M.x1 + 0.4 || z < M.z0 - 0.4 || z > M.z1 + 0.4) continue;
        let bi = -1, bd = 0.62;
        for (let j = 0; j < 16; j++) { const d = Math.hypot(x - clumps[j].x, z - clumps[j].z); if (d < bd) { bd = d; bi = j; } }
        if (bi >= 0) leaves[bi].push({ P, C, i, p: [x, P.getY(i), z, P.getW(i)], c: [C.getX(i), C.getY(i), C.getZ(i), C.getW(i)], h: Math.max(0.15, P.getY(i) - clumps[bi].y), ph: (i * 2.399) % 6.283 });
      }
    }
  };
  /** 把各丛的笔照此刻的抖、压、润重摆（没变的不动）；all 为真是全放回原样 */
  function relax(all = false) {
    for (let j = 0; j < 16; j++) {
      if (all) { shake[j] = press[j] = fresh[j] = 0; }
      const s = shake[j], q = press[j], f = fresh[j], sig = s > 0.004 ? -2 : q * 10 + f;
      if (!all && s <= 0.004 && sig === drawn[j]) continue;
      drawn[j] = s > 0.004 ? -2 : sig;
      const t = k.world.time;
      for (const l of leaves[j]) {
        const dx = Math.sin(t * 13 + l.ph) * 0.03 * s * l.h, dz = Math.cos(t * 11 + l.ph * 1.7) * 0.03 * s * l.h;
        l.P.setXYZW(l.i, l.p[0] + dx, l.p[1] - 0.085 * q * l.h + 0.02 * f * l.h, l.p[2] + dz, l.p[3] * (1 + 0.06 * f));
        // 润了：颜色深一点点、水灵一点（不变色相）
        const c = 1 - 0.1 * f;
        l.C.setXYZW(l.i, l.c[0] * c, l.c[1] * (c + 0.02 * f), l.c[2] * c, l.c[3] + Math.sin(t * 15 + l.ph) * 0.2 * s);
        l.P.addUpdateRange(l.i * 4, 4); l.C.addUpdateRange(l.i * 4, 4);
        l.P.needsUpdate = true; l.C.needsUpdate = true;
      }
    }
  }

  // —— 这一回 ——
  const cam = new Cam(k), key = new Press();
  const done = new Array<boolean>(16).fill(false);
  let phase: Phase = 'idle', me: At = { lane: -1, x: 0, z: 0 }, target = -1, queued = -1, again = false, water = SCOOP, pt = 0, landed = false, dripT = 0, pick = false, leftAt = -1e9, undo: (() => void) | null = null, tries = 0, told = false, season = '';
  const lip = new THREE.Vector3(), land = new THREE.Vector3();
  const count = () => done.filter(Boolean).length;
  /** 没浇的里头走过去最近的一丛 */
  const nearest = (): number => { let bi = -1, bd = 1e9; for (let i = 0; i < 16; i++) { if (done[i]) continue; const d = lenOf(me, route(me, standOf(i))); if (d < bd) { bd = d; bi = i; } } return bi; };
  /** 画里的小签：桶上「舀水」（瓢空了）；不然是身边没浇的几丛，走过去最近的那一丛添朱点 */
  const tags = () => {
    if (phase !== 'idle') return [];
    if (water <= 0) return [{ id: 'pail', text: '舀水', x: pailAt.x, y: pailAt.y + 0.42, z: pailAt.z, kind: 'hot' }];
    const next = nearest(), p = k.player.pos, top = k.season === 'autumn' ? 0.95 : k.season === 'spring' ? 0.62 : 0.78;
    return clumps.map((c, i) => ({ i, c, d: Math.hypot(c.x - p.x, c.z - p.z) })).filter((o) => !done[o.i] && (o.i === next || o.d < 2.7))
      .sort((a, b) => (a.i === next ? -1 : b.i === next ? 1 : a.d - b.d)).slice(0, 5)
      .map((o) => ({ id: `m${o.i}`, text: '浇', x: o.c.x, y: o.c.y + top, z: o.c.z, kind: o.i === next ? 'hot' : null }));
  };
  const hintText = () => {
    if (phase === 'dip') return '舀一瓢';
    if (phase === 'leave') return '收了瓢，顺着行间出来';
    if (water <= 0) return '瓢空了。按「舀」，回桶边舀一瓢';
    if (tries === 0 && count() === 0) return '按「浇」，或点哪丛浇哪丛';
    return '';
  };
  const ui = (extra: Record<string, unknown> = {}) => set({
    kind: 'mums', title: '浇菊', count: count(), total: 16, hint: hintText(), meter: { v: water / SCOOP, label: '瓢' },
    ...(phase === 'leave' ? {} : { hold: { id: 'go', label: water <= 0 && phase !== 'dip' ? '舀' : '浇' }, keys: [{ key: '空格', label: water <= 0 ? '回去舀水' : '浇下一丛，按住接着浇' }], choices: [{ id: 'done', label: '罢' }] }),
    tags: tags(), ...extra,
  });

  // —— 镜头：在人的右手边（西南），略俯看——瓢与水朝着镜头，草堂在后面，人的身子不挡着花 ——
  const wide = () => k.world.size.x > k.world.size.y;
  const shotOf = (a: { x: number; z: number }, c: { x: number; z: number }, far = 1) => {
    const m = V((a.x + c.x) / 2, YARD_Y, (a.z + c.z) / 2), f = far * (wide() ? 1.2 : 1.12);
    return { pos: m.clone().add(V(-2.0 * f, 1.6 * f, 1.62 * f)), look: m.clone().add(V(0.08, wide() ? 0.6 : 0.46, 0.02)) };
  };
  const aim = (a: { x: number; z: number }, c: { x: number; z: number }) => { const s = shotOf(a, c); cam.aim(s.pos, s.look); };
  /** 先看得见东边几丛、桶与人的一个机位 */
  const opening = () => ({ pos: V(M.x1 - 3.3, YARD_Y + 2.5, M.z0 + 6.1), look: V(M.x1 - 0.15, YARD_Y + 0.35, M.z0 + 2.7) });

  // —— 手里的瓢：f 是瓢柄往前指到几成平（π/2 平端着、口朝上；往 0 去是往前往下倾，水就从前沿出来） ——
  const ladleAt = (lx: number, ly: number, lz: number, f: number, rate: number) => k.player.av.reach('R', loc(k, lx, ly, lz), { dir: dirL(k, 0.04, -Math.cos(f), Math.sin(f)), palm: dirL(k, 0, Math.sin(f), Math.cos(f)), rate });
  const carry = (rate = 8) => ladleAt(-0.21, 0.98, 0.32, 1.5, rate);
  const level = (v: number) => { const s = Math.sqrt(Math.max(0, Math.min(1, v))); pool.visible = s > 0.12; pool.scale.setScalar(0.35 + 0.65 * s); pool.position.z = -0.05 + 0.04 * s; };

  const go = (i: number) => {
    if (i < 0 || done[i]) return;
    if (phase !== 'idle') { queued = i; return; }
    if (water <= 0) { queued = i; dip(); return; }
    tries++;
    const to = standOf(i), path = route(me, to);
    target = i; phase = 'walk'; aim(to, clumps[i]);
    ui();
    k.player.goThru(path, () => {
      me = to; k.player.faceTo = Math.atan2(clumps[i].x - to.x, clumps[i].z - to.z);
      phase = 'pour'; pt = 0; landed = false; dripT = 0;
      ui();
    });
  };
  /** 回桶边舀一瓢 */
  const dip = () => {
    if (phase !== 'idle') return;
    const to: At = { lane: -1, x: pailAt.x + DIP_D, z: pailAt.z }, path = route(me, to);
    phase = 'walk'; target = -1; aim(to, pailAt);
    ui();
    k.player.goThru(path, () => {
      me = to; k.player.faceTo = Math.atan2(pailAt.x - to.x, pailAt.z - to.z);
      phase = 'dip'; pt = 0; k.player.av.setPose('crouch', 0.6);
      ui();
    });
  };
  const next = () => { if (phase !== 'idle') { again = true; return; } if (water <= 0) dip(); else go(nearest()); };
  /** 一下做完了：有排着的、还按着的就接着来；没有就停下等人（back 为真时镜头退回看得见圃的机位） */
  const settle = (back = false) => {
    phase = 'idle'; target = -1;
    if (queued >= 0 && !done[queued] && water > 0) { const q = queued; queued = -1; again = false; go(q); return; }
    queued = -1;
    if ((again || key.down) && count() < 16) { again = false; next(); return; }
    again = false;
    ui();
    if (back) { const o = opening(); cam.aim(o.pos, o.look); }
  };
  /** 收了瓢往外走：在圃里的先顺着行间走到外头再起身 */
  const leave = () => {
    // 在圃外，或正往外走时又按了一下：这就起身
    if (phase === 'leave' || !inBed()) { k.exitAct(); return; }
    k.player.stop();
    phase = 'leave'; ui();
    // 从脚下这一道，东头、西头哪边近往哪边出去
    const p = k.player.pos, b = laneHere(), X = Math.abs(p.x - XE) <= Math.abs(p.x - XW) ? XE : XW;
    k.player.goThru([...along(b, p.x, X), [X, laneZ(b, X)]], () => k.exitAct(), 0.12);
  };
  const inBed = () => { const p = k.player.pos; return p.x > M.x0 - 0.25 && p.x < M.x1 + 0.25 && p.z > M.z0 - 0.25 && p.z < M.z1 + 0.25; };
  /** 脚下离得最近的是第几道 */
  const laneHere = () => { const p = k.player.pos; let bi = 1, bd = 1e9; for (let b = 1; b <= 3; b++) { const d = Math.abs(p.z - laneZ(b, p.x)); if (d < bd) { bd = d; bi = b; } } return bi; };

  // 起身以后湿痕慢慢干：一分半钟里还湿着（走开一会儿回来接着浇），再缩回去；花也放回原样
  let hot = false;
  onFrame(k, 'mums', (dt) => {
    if (!wet) return;
    const acting = k.act === act;
    if (!acting && !hot) return;
    const dry = !acting && performance.now() - leftAt > 90000;
    let moving = false, left = false;
    for (let i = 0; i < 16; i++) {
      const want = done[i] && !dry ? 1 : target === i && landed && phase === 'pour' ? 0.92 : 0, was = wet.k[i];
      if (was !== want) { wet.k[i] = want > was ? Math.min(want, was + dt * 0.9) : Math.max(want, was - dt * 0.12); moving = true; }
      if (wet.k[i] > 0) left = true;
      const hitNow = acting && phase === 'pour' && target === i && landed && pt < OUT1 + FALL;
      const sh = hitNow ? 1 : 0, pr = hitNow ? 1 : 0, fr = done[i] && !dry ? 1 : 0;
      shake[i] += (sh - shake[i]) * Math.min(1, dt * (sh ? 9 : 1.8)); if (!sh && shake[i] < 0.004) shake[i] = 0;
      press[i] += (pr - press[i]) * Math.min(1, dt * (pr ? 7 : 3.2)); if (!pr && press[i] < 0.004) press[i] = 0;
      if (fresh[i] !== fr) fresh[i] = fr > fresh[i] ? Math.min(1, fresh[i] + dt * 0.8) : Math.max(0, fresh[i] - dt * 0.2);
    }
    if (moving) wet.draw();
    relax();
    if (dry && !left) { hot = false; done.fill(false); }
  });

  const act: Act = {
    id: 'mums', name: '浇菊', anchor: edge.position.clone().add(V(0, 0.9, 0)), spot: before(edge, DIP_D), radius: 2.2, state, noZoom: true,
    enter() {
      // 刚才浇到一半走开、土还湿着：接着浇；不然（换了季也是——花换了一套笔）从头来
      if (count() === 16 || performance.now() - leftAt > 90000 || season !== k.season) { done.fill(false); if (wet) { wet.k.fill(0); wet.draw(); } gather(); season = k.season; }
      pour ??= new Pour(k); wet ??= new WetSoil(k, clumps);
      hot = true; key.reset(); target = -1; queued = -1; again = false; water = 0; tries = 0; landed = false;
      me = { lane: -1, x: k.player.pos.x, z: k.player.pos.z };
      // 先蹲下，拿起搭在桶沿上的瓢，舀满
      phase = 'dip'; pt = 0; pick = true;
      const av = k.player.av;
      av.setHands('free'); av.setPose('crouch', 0.6);
      const o = opening(); cam.start(o.pos, o.look, 44, 1.5);
      if (k.season === 'winter' && !told) { told = true; k.note('菊残了，枝头犹有几朵，根边冒出脚芽。浇根便好', 'mums'); }
      ui();
    },
    exit() {
      leftAt = performance.now();
      if (pour) pour.mesh.visible = false;
      undo?.(); undo = null; pool.visible = false;
      const av = k.player.av, p = k.player; av.reach('R', null); av.lookAt(null); av.bow = 0; p.stop(); pick = false;
      // 还在圃里就硬收了（连按两下 Esc）：人放到圃外最近的一侧
      if (inBed()) { const X = Math.abs(p.pos.x - XE) <= Math.abs(p.pos.x - XW) ? XE : XW; p.teleport(X, laneZ(laneHere(), X), p.yaw); }
      // 起身时不挪回桶边（exitAct 会把人挪到 spot）：先把位置借给它，下一刻还回来
      const s = act.spot, back = { x: s.x, z: s.z, yaw: s.yaw };
      s.x = p.pos.x; s.z = p.pos.z;
      queueMicrotask(() => Object.assign(s, back));
    },
    update(dt) {
      const e = key.step(dt), av = k.player.av, t = k.world.time;
      cam.update(dt, 1.9);
      if (phase === 'done' || phase === 'leave') { carry(6); return; }
      if (e.pressed && phase !== 'idle') again = true;
      if (phase === 'idle') {
        carry(6); av.bow = Math.max(0, av.bow - dt); av.lookAt(null);
        if (e.pressed) next();
        return;
      }
      if (phase === 'walk') {
        carry(9);
        const p = k.player, to = target >= 0 ? standOf(target) : { x: pailAt.x + DIP_D, z: pailAt.z }, c = target >= 0 ? clumps[target] : pailAt;
        if (Math.hypot(to.x - p.pos.x, to.z - p.pos.z) > 1.9) aim(p.pos, { x: p.pos.x + Math.sin(p.yaw) * 0.5, z: p.pos.z + Math.cos(p.yaw) * 0.5 });
        else aim(to, c);
        return;
      }
      pt += dt;
      if (phase === 'dip') {
        // 舀水：蹲下，瓢头斜着伸进桶里的水，一翻一提，平端着站起来（头一回先把搭在桶沿上的瓢拿起来）
        const d = Math.hypot(pailAt.x - k.player.pos.x, pailAt.z - k.player.pos.z);
        av.lookAt(pailAt.clone().add(V(0, 0.22, 0)));
        const a = ease(Math.min(1, pt / 0.75)), b = ease(Math.max(0, Math.min(1, (pt - 1.0) / 0.5))), c2 = ease(Math.max(0, Math.min(1, (pt - 1.5) / 0.6)));
        if (pick) {
          av.reach('R', gourdL.getWorldPosition(new THREE.Vector3()), { dir: dirL(k, 0.1, -0.5, 1), palm: dirL(k, 0, 1, 0.4), rate: 9 });
          if (pt > 0.8) { pick = false; undo = hold(gourdL, av.joints.handR, [0, 0.0, 0.015], [0, 0, 0]); }
        } else if (b <= 0) ladleAt(-0.03, lerp(0.8, 0.5, a), lerp(0.34, d - 0.16, a), lerp(1.4, 0.45, a), 11);
        else ladleAt(lerp(-0.03, -0.21, Math.max(b, c2)), lerp(lerp(0.5, 0.74, b), 0.98, c2), lerp(d - 0.16, 0.33, b), lerp(0.45, 1.5, Math.min(1, b * 1.5)), 11);
        if (pt > 0.85 && pt - dt <= 0.85) { k.sfx('ripple', { vel: 0.45 }); level(0); }
        if (pt > 1.15 && pt - dt <= 1.15) { level(1); k.sfx('water', { vel: 0.3 }); farmOf(k).bits.emit('drop', pailAt.clone().add(V(0, 0.36, 0)), V(0, 0.7, 0), 5, 0.3, YARD_Y + 0.2); }
        if (pt > 1.5 && pt - dt <= 1.5) av.setPose('stand', 0.6);
        if (pt >= 2.15) { water = SCOOP; av.lookAt(null); settle(true); }
        return;
      }
      // 浇：把瓢送到花上方，往前一倾，水落到根上
      const c = clumps[target], p = k.player, d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z), zh = Math.max(0.28, Math.min(0.5, d - 0.44));
      const up = ease(Math.min(1, pt / RAISE)), tilt = ease(Math.max(0, Math.min(1, (pt - RAISE) / TILT))), back = ease(Math.max(0, Math.min(1, (pt - OUT1) / BACK)));
      const f = lerp(1.5, 0.3 - 0.08 * Math.max(0, pt - RAISE - TILT), tilt) * (1 - back) + 1.5 * back, w = up * (1 - back);
      av.lookAt(c.clone().add(V(0, 0.35, 0)));
      av.bow = 0.24 * w;
      ladleAt(lerp(-0.21, -0.08, w), lerp(0.98, 1.03, w), lerp(0.32, zh, w), f, 12);
      // 水：从瓢的前沿出来，落到根边（离人近的这一侧一点）
      gourdL.updateWorldMatrix(true, false);
      gourdL.localToWorld(lip.set(0, 0.352, 0.004));
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      land.set(c.x - fx * 0.07, c.y + 0.02, c.z - fz * 0.07);
      const u1 = Math.max(0, Math.min(1, (pt - OUT0) / FALL)), u0 = Math.max(0, Math.min(1, (pt - OUT1) / FALL));
      if (u1 > 0 && u0 < 1) pour!.set(lip, land, u0, u1, t); else pour!.mesh.visible = false;
      level((water - Math.max(0, Math.min(1, (pt - OUT0) / (OUT1 - OUT0)))) / SCOOP);
      if (pt > OUT0 && pt - dt <= OUT0) k.sfx('water', { vel: 0.5 });
      if (!landed && u1 >= 1) { landed = true; k.fx?.burst('splash', land.clone().setY(c.y + 0.12), 6); }
      if (landed && u0 < 1) {
        dripT -= dt;
        if (dripT <= 0) {
          dripT = 0.055;
          const B = farmOf(k).bits;
          // 根边溅起来的、从枝叶上滴下来的
          B.emit('drop', land, V(0, 1.25, 0), 2, 0.55, c.y + 0.015);
          if (Math.random() < 0.5) B.emit('drop', c.clone().add(V((Math.random() - 0.5) * 0.3, 0.3 + 0.25 * Math.random(), (Math.random() - 0.5) * 0.3)), V(0, -0.1, 0), 1, 0.12, c.y + 0.015);
        }
      }
      if (pt >= OUT1 + BACK + 0.12) {
        pour!.mesh.visible = false;
        done[target] = true; water--; level(water / SCOOP); av.lookAt(null); av.bow = 0;
        if (count() === 16) {
          phase = 'done';
          const o = shotOf(me, c, 1.5); cam.aim(o.pos, o.look);
          const ju = POEMS.find((v) => v.lines.some((l) => l.includes('菊')));
          const sy = sayingFor('flower');
          k.log({ kind: 'mums', n: 16 });
          set({ kind: 'read', title: '十六丛都浇过了', lines: ju ? ju.lines : undefined, text: ju ? undefined : sy?.text ?? '一分为二，二分为四，四分为八，八分为十六。', source: ju ? `${ju.author}《${ju.title}》　${ju.source}` : sy?.source, choices: [{ id: 'done', label: '放下瓢' }] });
        } else settle();
      }
    },
    input: {
      tap(pt2) {
        if (phase === 'done' || phase === 'leave') return true;
        // 点哪一丛：照它在画面上的样子认，指头大的余量；已经浇过的说一声
        let bi = -1, bd = 1;
        for (let i = 0; i < 16; i++) {
          const a = k.nav.project(V(clumps[i].x, clumps[i].y, clumps[i].z), { x: 0, y: 0, visible: false, dist: 0 }), b = k.nav.project(V(clumps[i].x, clumps[i].y + 0.7, clumps[i].z), { x: 0, y: 0, visible: false, dist: 0 });
          if (!a.visible && !b.visible) continue;
          const cy = (a.y + b.y) / 2, ry = Math.abs(a.y - b.y) / 2 + 16, rx = Math.max(30, ry * 0.72);
          const q = Math.hypot((pt2.x - (a.x + b.x) / 2) / rx, (pt2.y - cy) / ry) + (done[i] ? 0.15 : 0);
          if (q < bd) { bd = q; bi = i; }
        }
        const pl = k.nav.project(V(pailAt.x, pailAt.y + 0.2, pailAt.z), { x: 0, y: 0, visible: false, dist: 0 });
        if (pl.visible && Math.hypot(pt2.x - pl.x, pt2.y - pl.y) < 36 && (bi < 0 || water <= 0)) { if (water < SCOOP) dip(); return true; }
        if (bi < 0) return true;
        if (done[bi]) { if (phase === 'idle') put({ hint: '这一丛浇过了' }); return true; }
        go(bi);
        return true;
      },
    },
    cmd(c, arg) {
      if (c === 'go') key.cmd(arg);
      else if (c === 'tag' && typeof arg === 'string') { if (arg === 'pail') dip(); else go(Number(arg.slice(1))); }
      else if (c === 'done') leave();
    },
  };
  return act;
}

// —— 小车 ——
function cart(k: Anlewo): Act | null {
  const a = anchor(k, 'cart');
  if (!a) return null;
  const { state, set } = base(k);
  const pm = poemOf(['xiaoche', 'xiaoche-xing'], '小车');
  // 车身在草棚当中（总图上的位置）；人站在车的南边，面朝车
  const C = SITE.more.cart, rail = V(C.x + 0.1, a.position.y + 0.95, C.z + 0.42);
  return {
    id: 'cart', name: '小车', anchor: V(C.x, a.position.y + 1.6, C.z), spot: { x: C.x + 0.1, z: C.z + 0.95, yaw: Math.PI }, radius: 2.2, state, noZoom: true,
    enter() {
      const av = k.player.av;
      av.setHands('free'); av.reach('R', rail, { rate: 4 }); av.lookAt(V(C.x - 0.6, a.position.y + 0.8, C.z));
      k.nav.setPose(shot(V(C.x, a.position.y + 0.6, C.z), 0.6, 4.2, 0.9, 0.2, 42, { yaw: 20, up: 10, down: 8 }), 1.6);
      set({ kind: 'read', title: '小车', lines: pm?.lines ?? [], text: pm ? undefined : '小车一辆，一人独坐。出门不远，随处可停。', source: pm ? `${pm.author}《${pm.title}》　${pm.source}` : undefined, choices: [{ id: 'done', label: '下车' }] });
      k.log({ kind: 'read', text: '小车' });
    },
    exit() { k.player.av.reach('R', null); k.player.av.lookAt(null); },
    cmd(c) { if (c === 'done') k.exitAct(); },
  };
}

// —— 讨茶 ——
function roadTea(k: Anlewo): Act | null {
  const a = anchor(k, 'teaJar');
  if (!a) return null;
  const { state, set } = base(k);
  let t = -1;
  const head = new THREE.Vector3();
  return {
    id: 'roadTea', name: '讨茶', anchor: a.position.clone().add(V(0, 0.7, 0)), spot: before(a, 0.6), radius: 2.0, state,
    enter() {
      t = 0;
      k.player.av.setHands('free');
      k.nav.setPose(shot(a.position, a.rotation.y + Math.PI + 0.5, 3.6, 0.35, 0.1, 42), 1.4);
      set({ kind: 'read', title: '茶亭', text: '瓮里盛着凉茶，旁边几只粗碗。不知谁家放在这里，过路人渴了，便舀一碗。', hint: '' });
    },
    exit() { k.player.av.reach('R', null); },
    update(dt) {
      if (t < 0) return;
      t += dt;
      const av = k.player.av;
      av.joints.head.getWorldPosition(head);
      if (t < 1.4) av.reach('R', a.position.clone().add(V(0, 0.05, 0)), { rate: 5 });
      else if (t < 3.2) { av.reach('R', head.clone().add(V(0, -0.08, 0)).addScaledVector(V(Math.sin(k.player.yaw), 0, Math.cos(k.player.yaw)), 0.12), { rate: 4 }); if (t - dt < 1.4) k.sfx('bowl', { vel: 0.4 }); }
      else { av.reach('R', null); t = -1; k.log({ kind: 'roadTea' }); set({ kind: 'read', title: '茶亭', text: '喝罢一碗，把碗搁回原处。', choices: [{ id: 'done', label: '谢过，走了' }] }); }
    },
    cmd(c) { if (c === 'done') k.exitAct(); },
  };
}

export function create(k: Anlewo): Act[] {
  return [mums(k), cart(k), roadTea(k)].filter((a): a is Act => !!a);
}
