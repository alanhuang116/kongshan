/**
 * 踢（蹴鞠里的颠、传、挑）：一只脚照着时刻去碰鞠。这里只有数——脚此刻在哪、怎么斜，胯与肩怎么跟着，前襟掀开几成；摆上去的是 figure.ts。
 *
 * 坐标是小人自己的（原点在两脚之间的地面，+z 朝前，+x 左手边；身量已经折过）。时刻以碰上的那一刻为 0：之前是负的，之后是正的。
 *   备（READY 之前起）  身子移到撑着的那只脚上，要踢的那只脚跟提起来、往后收一点。没按「踢」也这样备着。
 *   收（起脚的那一刻起）脚再往后上方收一收，蓄着。
 *   抡（至多 SWING 秒） 膝带着小腿往前送；t = 0 时脚背正好碰着鞠。起脚起得晚，就抡得快些。
 *   随                顺势再送一点：颠是往上一托，传是往前上方送出去，挑是脚尖往上一带。
 *   收回              脚落回原处。
 * 撑着的那只脚从头到尾不动。两手往两边张开一点：踢右脚时左臂往前、右臂往后（踢左脚反过来）。
 */

/** up 颠（脚背托起来）· pass 传（脚背往前上方送）· chip 挑（脚尖把地上的鞠挑起来，发球用） */
export type KickKind = 'up' | 'pass' | 'chip';

/** 一脚（小人的坐标） */
export interface KickIn {
  /** 哪只脚：+1 左，−1 右 */
  s: number;
  kind: KickKind;
  /** 碰上那一刻鞠心在哪、鞠的半径 */
  bx: number; by: number; bz: number; r: number;
  /** 离碰上的那一刻几秒（之前是负的）；哪一刻起的脚（也从碰上算，负的；还没起脚是 null） */
  t: number; press: number | null;
  /** 鞋的大小（女子的鞋小一点）：宽、高、长各是几倍 */
  shoe: readonly [number, number, number];
}
/** 这一刻的样子：脚（鞋底心）在哪、怎么斜；胯挪多少、身子前倾多少、胯与肩各扭多少；臂张开几成、抡到几成；前襟掀开几成 */
export interface KickOut {
  x: number; y: number; z: number; pitch: number; yaw: number;
  px: number; py: number; pz: number; lean: number; yawP: number; yawS: number;
  arm: number; swing: number; open: number;
}
export const newKickOut = (): KickOut => ({ x: 0, y: 0, z: 0, pitch: 0, yaw: 0, px: 0, py: 0, pz: 0, lean: 0, yawP: 0, yawS: 0, arm: 0, swing: 0, open: 0 });

/** 碰上之前几秒开始备；抡至多几秒；各样的「随」几秒、碰上以后几秒脚落回地上 */
export const READY = 0.62, SWING = 0.24;
export const FOLLOW: Record<KickKind, number> = { up: 0.17, pass: 0.2, chip: 0.2 };
export const DONE: Record<KickKind, number> = { up: 0.56, pass: 0.64, chip: 0.6 };
/** 碰鞠时脚的斜（弧度，脚尖朝下为正） */
const PITCH: Record<KickKind, number> = { up: -0.24, pass: 0.3, chip: -0.06 };
/** 碰鞠的那一点在鞋面上多靠前（鞋的坐标，米）：脚背的前半——再靠后，鞠就挤着小腿了 */
const SPOT_Z = 0.114;
/** 「随」把脚送到碰鞠处的哪边：上、前 */
const SEND: Record<KickKind, readonly [number, number]> = { up: [0.05, 0.0], pass: [0.12, 0.17], chip: [0.1, 0.11] };

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** 鞋面在鞋心线上 z 处多高（与 parts.ts 的 buildFoot 同一条线） */
export function shoeTop(z: number): number {
  const t = clamp((z + 0.062) / 0.214, 0, 1);
  const eh = t < 0.16 ? Math.sqrt(Math.max(0, 1 - ((0.16 - t) / 0.16) ** 2)) : 1, et = t > 0.74 ? Math.sqrt(Math.max(0, 1 - ((t - 0.74) / 0.26) ** 2)) : 1;
  return (0.056 - 0.028 * Math.pow(t, 1.4)) * (0.72 + 0.28 * eh) * (0.5 + 0.5 * et) + 0.007 * Math.pow(Math.max(0, (t - 0.7) / 0.3), 2);
}

/** 碰上那一刻脚该在哪（鞋底心）、怎么斜：鞠心给定，鞠面正好贴着鞋面上那一点 */
export function contactFoot(k: Pick<KickIn, 'kind' | 'bx' | 'by' | 'bz' | 'r' | 'shoe'>): { x: number; y: number; z: number; pitch: number } {
  const th = PITCH[k.kind], [, sy, sz] = k.shoe, c = Math.cos(th), s = Math.sin(th);
  // 鞋面上那一点，与那里朝外的方向（从正上方往前歪多少）
  let cy: number, cz: number, tilt: number;
  if (k.kind === 'chip') { cy = 0.026 * sy; cz = 0.147 * sz; tilt = 1.1; }
  else {
    cy = shoeTop(SPOT_Z) * sy; cz = SPOT_Z * sz;
    const d = ((shoeTop(SPOT_Z + 0.008) - shoeTop(SPOT_Z - 0.008)) * sy) / (0.016 * sz);
    tilt = th + Math.atan(-d);
  }
  return { x: k.bx, y: k.by - k.r * Math.cos(tilt) - (cy * c - cz * s), z: k.bz - k.r * Math.sin(tilt) - (cy * s + cz * c), pitch: th };
}

/** 这一刻的样子写进 o。g 是那只脚本来（步态给的）站着的地方 */
export function kickPose(k: KickIn, g: { x: number; y: number; z: number }, o: KickOut): KickOut {
  const { s, t, kind } = k, F = FOLLOW[kind], D = DONE[kind];
  const C = contactFoot(k), up = SEND[kind][0], fw = SEND[kind][1];
  // 备着、收着：脚跟提起来、往后一点；起了脚再往后上方收
  const ground = kind === 'chip';
  const rest = (tt: number) => {
    const r = smooth(-READY, -READY + 0.28, tt), c = k.press == null ? 0 : smooth(k.press, k.press + 0.13, tt);
    const bx = g.x + s * 0.006, by = ground ? 0.03 : 0.052, bz = g.z - 0.075, kx = g.x + s * 0.012, ky = ground ? 0.06 : 0.118, kz = g.z - (ground ? 0.13 : 0.19);
    return {
      x: lerp(g.x, lerp(bx, kx, c), Math.max(r, c)), y: lerp(g.y, g.y + lerp(by, ky, c), Math.max(r, c)), z: lerp(g.z, lerp(bz, kz, c), Math.max(r, c)),
      pitch: lerp(0, lerp(0.34, ground ? 0.3 : 0.62, c), Math.max(r, c)), r: Math.max(r, c),
    };
  };
  const t0 = k.press == null ? 1e9 : Math.max(k.press, -SWING);
  let x: number, y: number, z: number, pitch: number, sw = 0;
  if (t < t0 && t < 0) {
    const a = rest(t);
    x = a.x; y = a.y; z = a.z; pitch = a.pitch;
  } else if (k.press == null) {
    // 到了也没起脚：提着的脚放回去
    const a = rest(-0.001), e = smooth(0, 0.3, t);
    x = lerp(a.x, g.x, e); y = lerp(a.y, g.y, e); z = lerp(a.z, g.z, e); pitch = a.pitch * (1 - e);
  } else if (t < 0) {
    // 抡：越到跟前越快；末了的方向、快慢接得上「随」
    const T = Math.max(1e-3, -t0), v = clamp((t + T) / T, 0, 1), P = 1.35, u = Math.pow(v, P), a = rest(t0);
    const m = (2 * T) / (F * P), my = Math.min(up * m, 0.2), mz = Math.min(fw * m, 0.3);
    const h00 = 2 * u * u * u - 3 * u * u + 1, h01 = 1 - h00, h11 = u * u * u - u * u;
    x = lerp(a.x, C.x, h01); y = a.y * h00 + C.y * h01 + my * h11; z = a.z * h00 + C.z * h01 + mz * h11;
    // 经过身下时脚掌离地（脚尖朝下，抬得够高）；小腿甩出去，脚尖再按碰鞠时的斜
    pitch = lerp(a.pitch, C.pitch, smooth(0.25, 1, u));
    sw = h01;
  } else if (t < F) {
    const v = t / F, e = 1 - (1 - v) * (1 - v);
    x = C.x; y = C.y + up * e; z = C.z + fw * e; pitch = lerp(C.pitch, C.pitch - (kind === 'pass' ? 0.2 : 0.1), e); sw = 1;
  } else {
    const e = smooth(F, D, t);
    x = lerp(C.x, g.x, e); y = lerp(C.y + up, g.y, e) + 0.025 * Math.sin(Math.PI * e); z = lerp(C.z + fw, g.z, smooth(F, F + (D - F) * 0.86, t));
    pitch = lerp(C.pitch - (kind === 'pass' ? 0.2 : 0.1), 0, smooth(F, D - 0.06, t)); sw = 1 - smooth(F, D, t);
  }
  // 鞋头、鞋跟都不插进地里
  const low = pitch > 0 ? 0.15 * k.shoe[2] * Math.sin(pitch) : -0.06 * k.shoe[2] * Math.sin(pitch), off = Math.hypot(y - g.y, z - g.z) > 1e-4 ? 0.003 : 0;
  y = Math.max(y, g.y + low + off);
  o.x = x; o.y = y; o.z = z; o.pitch = pitch; o.yaw = -s * 0.13 * smooth(0, 0.2, Math.hypot(y - g.y, z - g.z));
  // 身子：移到撑着的那只脚上、膝略屈；抡的时候踢的那边胯往前送、肩反着扭；随的那一下上身略往后让
  const on = smooth(-READY, -READY + 0.3, t) * (1 - smooth(F, D, t));
  o.px = -s * 0.034 * on; o.py = -0.012 * on; o.pz = 0.012 * sw * on;
  o.lean = on * (0.035 * (1 - sw) - 0.07 * sw);
  o.yawP = on * s * (0.09 * (1 - sw) - 0.24 * sw); o.yawS = on * s * (-0.04 * (1 - sw) + 0.16 * sw);
  o.arm = smooth(-READY + 0.04, -READY + 0.36, t) * (1 - smooth(F + 0.08, D + 0.12, t)); o.swing = sw;
  // 前襟：脚往前过身下的时候就掀开（脚从摆脚底下出去；等脚伸到前头再掀，布先裹住鞋头、撑出去一大截，收回来又慢，就碰着鞠了）；脚还在身后时和走路一样裹着
  o.open = t >= t0 ? smooth(0.004, 0.03, y - g.y) * smooth(-0.06, 0.12, z - g.z) : 0;
  return o;
}

/** 这一脚走完了没有（脚已经落回原处） */
export const kickOver = (kind: KickKind, t: number) => t > DONE[kind] + 0.14;
