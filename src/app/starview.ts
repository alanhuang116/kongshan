/**
 * 星图的取景（纯数，不碰画布；测在 tests/starview.test.ts）：图上一点与屏上一点怎么互换，铺满、放大、挪动、转动各怎么算。
 *
 * 图上：盖天式——北极在原点，离北极多远按去极度匀着走，外规（洛阳看得见的最南）是 1，角度是赤经。
 * 屏上：北极落在台子上的 (x, y)，外规的半径是 R 个像素；lst 是此刻中天的赤经（中天朝下、东在左、西在右），turn 是在那之外又转了多少。
 */
export interface View { R: number; x: number; y: number; turn: number }
/** 台子多大；四边各让出多少（底下的小卡、四角的键） */
export interface Box { w: number; h: number }
export interface Pad { t: number; r: number; b: number; l: number }
export type Pt = [number, number];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** 图上 → 屏上 */
export function toScreen(v: View, lst: number, u: number, w: number): Pt {
  const s = Math.sin(lst + v.turn), c = Math.cos(lst + v.turn);
  return [v.x + v.R * (u * s - w * c), v.y + v.R * (u * c + w * s)];
}
/** 屏上 → 图上 */
export function toChart(v: View, lst: number, px: number, py: number): Pt {
  const s = Math.sin(lst + v.turn), c = Math.cos(lst + v.turn), X = (px - v.x) / v.R, Y = (py - v.y) / v.R;
  return [X * s + Y * c, Y * s - X * c];
}
/** 让图上的 q 正好落在屏上的 p（大小、转了多少都不变） */
export function pin(v: View, lst: number, q: Pt, p: Pt): View {
  const [a, b] = toScreen({ ...v, x: 0, y: 0 }, lst, q[0], q[1]);
  return { ...v, x: p[0] - a, y: p[1] - b };
}

/** 让出四边以后当中那一块的中点 */
export const middle = (box: Box, pad: Pad): Pt => [(pad.l + box.w - pad.r) / 2, (pad.t + box.h - pad.b) / 2];
const inner = (box: Box, pad: Pad): Box => ({ w: Math.max(40, box.w - pad.l - pad.r), h: Math.max(40, box.h - pad.t - pad.b) });

/** 全图：整张圆图都看得见 */
export function fitAll(box: Box, pad: Pad): View {
  const i = inner(box, pad), [x, y] = middle(box, pad);
  return { R: Math.min(i.w, i.h) / 2, x, y, turn: 0 };
}
/** 此刻的地平在图上占多大（北极为心，往左右、往上、往下各伸出多少） */
export interface Reach { side: number; up: number; down: number }
export function horizonReach(lat: number, span: number): Reach {
  const r: Reach = { side: 0, up: 0, down: 0 }, f = lat * (Math.PI / 180);
  for (let a = 0; a < 360; a += 1) {
    const A = a * (Math.PI / 180), dec = Math.asin(Math.cos(f) * Math.cos(A)), k = Math.cos(dec) || 1e-9;
    // 时角：sin H = −sin A / cos δ，cos H = −tan φ · tan δ
    const sinH = -Math.sin(A) / k, cosH = -Math.tan(f) * Math.tan(dec), d = (90 - dec * (180 / Math.PI)) / span;
    r.side = Math.max(r.side, Math.abs(d * sinH)); r.up = Math.max(r.up, -d * cosH); r.down = Math.max(r.down, d * cosH);
  }
  return r;
}
/** 此刻：把地平以上的那片天铺满（至少与全图一样大）。竖着的屏上宽先不够，两边贴着地平的那一线让它出去一点，图就能大一成半 */
export function fitSky(box: Box, pad: Pad, h: Reach): View {
  const i = inner(box, pad), all = fitAll(box, pad), R = Math.max(all.R, Math.min((1.16 * i.w) / (2 * h.side), i.h / (h.up + h.down)));
  return { R, x: all.x, y: pad.t + (i.h - (h.up + h.down) * R) / 2 + h.up * R, turn: 0 };
}

/** 最小是全图；最大到一度占 perDeg 个像素（大屏上至少是全图的四倍） */
export function limits(box: Box, pad: Pad, span: number, perDeg = 16): [number, number] {
  const min = fitAll(box, pad).R;
  return [min, Math.max(min * 4, span * perDeg)];
}
/** 以屏上的 p 为准放大 k 倍：p 底下的那颗星不动 */
export function zoomAt(v: View, lst: number, k: number, p: Pt, lim: [number, number]): View {
  return pin({ ...v, R: clamp(v.R * k, lim[0], lim[1]) }, lst, toChart(v, lst, p[0], p[1]), p);
}
/**
 * 两指：前一刻在 a0、b0，这一刻在 a1、b1。当中那一点跟着手走，张开多少放大多少，twist 为真时转多少图也转多少。
 * 屏上的角度往右下转为正；图要跟着转同样多，turn 就减去这么多
 */
export function pinch(v: View, lst: number, a0: Pt, b0: Pt, a1: Pt, b1: Pt, lim: [number, number], twist: boolean): View {
  const m0: Pt = [(a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2], m1: Pt = [(a1[0] + b1[0]) / 2, (a1[1] + b1[1]) / 2];
  const d0 = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]), d1 = Math.hypot(b1[0] - a1[0], b1[1] - a1[1]), q = toChart(v, lst, m0[0], m0[1]);
  const k = d0 > 1 && d1 > 1 ? d1 / d0 : 1, turn = twist ? v.turn - between(a0, b0, a1, b1) : v.turn;
  return pin({ ...v, R: clamp(v.R * k, lim[0], lim[1]), turn }, lst, q, m1);
}
/** 两指连线转过的角度（−π…π，屏上往右下转为正） */
export function between(a0: Pt, b0: Pt, a1: Pt, b1: Pt): number {
  return wrap(Math.atan2(b1[1] - a1[1], b1[0] - a1[0]) - Math.atan2(b0[1] - a0[1], b0[0] - a0[0]));
}
/** 化到 −π…π */
export const wrap = (a: number) => { const t = (a + Math.PI) % (Math.PI * 2); return (t < 0 ? t + Math.PI * 2 : t) - Math.PI; };

/**
 * 不让图跑丢：当中那一点离北极有多远的限度。全图时正好居中，放大一点就松开一点；放得大了，外规边上的星也能挪到靠中间的地方
 */
export function clampView(v: View, box: Box, pad: Pad): View {
  const [cx, cy] = middle(box, pad), i = inner(box, pad), fit = fitAll(box, pad).R, s = clamp((v.R / fit - 1) * 4, 0, 1);
  const max = Math.max(0.42 * v.R * s, v.R - fit + 0.25 * Math.min(i.w, i.h) * s), dx = v.x - cx, dy = v.y - cy, d = Math.hypot(dx, dy);
  return d <= max ? v : { ...v, x: cx + (dx * max) / (d || 1), y: cy + (dy * max) / (d || 1) };
}

/** 从 a 到 b 的当中（k 从 0 到 1）：大小按倍数匀着变，屏上 c 那一点照着变，看起来是朝那里推过去，不绕远 */
export function blend(a: View, b: View, lst: number, c: Pt, k: number): View {
  if (k >= 1) return b;
  const R = a.R * Math.pow(b.R / a.R, k), qa = toChart(a, lst, c[0], c[1]), qb = toChart(b, lst, c[0], c[1]);
  const e = Math.abs(b.R / a.R - 1) < 1e-3 ? k : (1 - a.R / R) / (1 - a.R / b.R);
  return pin({ R, x: 0, y: 0, turn: a.turn + (b.turn - a.turn) * k }, lst, [qa[0] + (qb[0] - qa[0]) * e, qa[1] + (qb[1] - qa[1]) * e], c);
}

/** 一度占 p 个像素时，画到几等星：全图上只画亮的，越放大越多，最多到 max */
export const magAt = (p: number, max = 6) => clamp(3.55 + 1.15 * Math.log(Math.max(0.5, p)), 3.2, max);
/** 一颗 m 等星画多大（像素） */
export const dotAt = (m: number, p: number) => (0.5 + 0.55 * Math.pow(Math.max(0.1, magAt(p) + 0.6 - m), 0.9)) * (1 + 0.12 * Math.log(Math.max(1, p)));
