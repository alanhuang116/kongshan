/**
 * 星图的画与手势（册子里「星图」那一页用，见 sheets/StarSheet.tsx）。取景的算法在 starview.ts（纯数）。
 *
 * 画在一张画布上，不用一颗颗的 SVG：放大、拖动时每帧都要重画，手机上几千颗 SVG 圆点跟不上手。
 * 放大的是天，不是字：字、线、星点都照屏幕的大小画（字不小于十二个像素），越放大，画到的星越暗、写的名字越多，名字谁也不压着谁。
 *   一度占多少像素（ppd）决定画什么：全图上是三垣二十八宿与最亮的星；再近，各星官的名字；再近，一颗颗星的名字。
 * 图里的线（连线、宿界、黄道、地平……）存成 Path2D，坐标是「外规为 1」的图上坐标，画时用变换放到屏上，线宽按倍数除回来，转、放大都不用重算。
 *
 * 手势：一指拖动（看全图时是转）；两指开合放大，同时能挪、能转；双击、滚轮以那一点为准放大；按住 Shift 拖动是转；松手时带一点惯性。
 * 换大小、转屏：「此刻」「全图」照新的台子重新铺；放大着的，当中那一点不动。
 */
import { D2R, EQ_TO_GAL, LAT, eclVec } from '../world/env/stars/astro';
import { loadSky, segDist } from '../world/env/stars/catalog';
import { NOTES } from '../data/starlore';
import { between, blend, clampView, dotAt, fitAll, fitSky, horizonReach, limits, magAt, middle, pin, pinch, toChart, toScreen, wrap, zoomAt, type Box, type Pad, type Pt, type View } from './starview';

export type V3 = [number, number, number];
export interface SkyNow { /** J2000 赤道 → 世界（东、上、南）的矩阵，按行 */ M: number[]; sun: V3; moon: V3; planets: Array<{ name: string; alias: string; id: string; dir: V3; mag: number }> }
export type Sel = { kind: 'star' | 'ast'; i: number; star?: number } | { kind: 'planet'; i: number };
/** now 此刻地平以上的天；all 全图；free 人自己放大、挪过 */
export type Mode = 'now' | 'all' | 'free';
export interface ChartState { mode: Mode; /** 还能再放大、再缩小 */ in: boolean; out: boolean }

/** 外规在赤纬 −(90° − 纬度)；从北极到外规一共多少度；内规（终夜不落的那一圈）在图上的半径 */
export const SOUTH = 90 - LAT, SPAN = 90 + SOUTH, INNER = LAT / SPAN;
const raOf = (v: ArrayLike<number>) => Math.atan2(v[1], v[0]);
const decOf = (v: ArrayLike<number>) => Math.asin(Math.max(-1, Math.min(1, v[2])));
const app = (m: ArrayLike<number>, v: ArrayLike<number>): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const appT = (m: ArrayLike<number>, v: ArrayLike<number>): V3 => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
/** 一个方向在图上的哪一点 */
const at = (v: ArrayLike<number>): Pt => { const r = (90 - decOf(v) / D2R) / SPAN, a = raOf(v); return [r * Math.cos(a), r * Math.sin(a)]; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const XIU = new Set(['角宿', '亢宿', '氐宿', '房宿', '心宿', '尾宿', '箕宿', '斗宿', '牛宿', '女宿', '虚宿', '危宿', '室宿', '壁宿', '奎宿', '娄宿', '胃宿', '昴宿', '毕宿', '觜宿', '参宿', '井宿', '鬼宿', '柳宿', '星宿', '张宿', '翼宿', '轸宿']);
/** 除了二十八宿，全图上也写名字的几个 */
const NAMED = new Set(['北斗', '北极', '织女', '河鼓', '天津', '轩辕', '大角', '天狼', '老人', '五车', '北河', '南河', '北落师门', '王良']);

interface Ast { i: number; name: string; u: number; w: number; rad: number; kind: 0 | 1 | 2; dir: V3 }
interface Geo {
  u: Float32Array; w: Float32Array;
  asts: Ast[]; yuan: Array<{ name: string; u: number; w: number }>;
  /** 有名字的星（extra：某某增几，后来添补的，只在放得很大时写） */
  named: Array<{ i: number; name: string; known: boolean; extra: boolean }>;
  major: Path2D; minor: Path2D; ecl: Path2D; han: Path2D; xiu: Path2D;
  /** 连线两头的星（放大后暗的也点出来，不然线是断在空处的） */ ends: number[];
}
let cache: Geo | null = null;
function geo(): Geo {
  if (cache) return cache;
  const sky = loadSky(), S = sky.stars, n = S.n, u = new Float32Array(n), w = new Float32Array(n);
  for (let i = 0; i < n; i++) { const [a, b] = at(S.dir.subarray(i * 3, i * 3 + 3)); u[i] = a; w[i] = b; }
  const major = new Path2D(), minor = new Path2D(), ends = new Set<number>();
  for (const a of sky.asterisms) {
    const p = XIU.has(a.name) || NAMED.has(a.name) || /垣$/.test(a.name) ? major : minor;
    for (let k = 0; k + 1 < a.segs.length; k += 2) {
      const A = a.segs[k], B = a.segs[k + 1];
      if (Math.hypot(u[A], w[A]) > 1 || Math.hypot(u[B], w[B]) > 1) continue;
      p.moveTo(u[A], w[A]); p.lineTo(u[B], w[B]); ends.add(A); ends.add(B);
    }
  }
  const ecl = new Path2D(), han = new Path2D(), xiu = new Path2D();
  for (let l = 0; l <= 360; l += 2) { const [a, b] = at(eclVec(l * D2R, 0, 23.43928 * D2R)); if (l) ecl.lineTo(a, b); else ecl.moveTo(a, b); }
  // 银河：沿银道的一道，到外规外头就断开
  let on = false;
  for (let l = 0; l <= 360; l += 3) {
    const [a, b] = at(appT(EQ_TO_GAL, [Math.cos(l * D2R), Math.sin(l * D2R), 0]));
    if (Math.hypot(a, b) > 1.12) { on = false; continue; }
    if (on) han.lineTo(a, b); else han.moveTo(a, b);
    on = true;
  }
  // 二十八宿的界：从内规到外规，过各宿的距星
  for (const s of sky.ju) { const r = Math.hypot(u[s], w[s]) || 1; xiu.moveTo((u[s] / r) * INNER, (w[s] / r) * INNER); xiu.lineTo(u[s] / r, w[s] / r); }
  const asts = sky.asterisms.filter((a) => decOf(a.center) / D2R > -SOUTH + 0.5).map((a): Ast => {
    const [x, y] = at(a.center);
    return { i: a.i, name: a.name, u: x, w: y, rad: a.radius / D2R / SPAN, kind: XIU.has(a.name) ? 0 : NAMED.has(a.name) ? 1 : 2, dir: a.center };
  });
  const yuan = [0, 1, 2].map((r) => {
    let v: V3 = [0, 0, 0];
    for (const a of sky.asterisms) if (a.region === r && /垣$/.test(a.name)) v = [v[0] + a.center[0], v[1] + a.center[1], v[2] + a.center[2]];
    const l = Math.hypot(...v) || 1, [x, y] = at([v[0] / l, v[1] / l, v[2] / l]);
    return { name: sky.regions[r], u: x, w: y };
  });
  // 有名字的星：册子里有一句话的、亮的在前（星表本来就由亮到暗排）
  const named: Geo['named'] = [];
  for (let i = 0; i < n; i++) { const nm = sky.starName(i); if (nm && Math.hypot(u[i], w[i]) < 0.995) named.push({ i, name: nm, known: !!NOTES[nm], extra: nm.includes('增') }); }
  named.sort((a, b) => Number(b.known) - Number(a.known) || Number(a.extra) - Number(b.extra) || a.i - b.i);
  cache = { u, w, asts, yuan, named, major, minor, ecl, han, xiu, ends: [...ends] };
  return cache;
}

const REACH = horizonReach(LAT, SPAN);
const FONT = '"LXGW WenKai"';
/** 横着看的四方与四隅 */
const DIRS: Array<[string, number]> = [['北', 0], ['东', 90], ['南', 180], ['西', 270], ['东北', 45], ['东南', 135], ['西南', 225], ['西北', 315]];

interface Finger { x: number; y: number; x0: number; y0: number; t0: number }

export class StarChart {
  view: View = { R: 100, x: 0, y: 0, turn: 0 };
  mode: Mode = 'now';
  box: Box = { w: 1, h: 1 };
  /** 四边让出多少（底下的小卡、角上的键） */
  pad: Pad = { t: 20, r: 20, b: 20, l: 20 };
  sel: Sel | null = null;
  lst = 0;
  /** 压在图上的键、小卡占着的地方：不写名字 */
  private blocks: Array<[number, number, number, number]> = [];
  /** 画了几回、最近一回用了几毫秒、写了哪些名字（读数、测试看） */
  painted = 0; cost = 0; shown: Array<{ text: string; size: number; box: [number, number, number, number]; sel?: Sel }> = [];
  private ctx: CanvasRenderingContext2D;
  private g = geo();
  private data = loadSky();
  private now: SkyNow | null = null;
  private seen = new Set<string>();
  private hor = new Path2D(); private below = new Path2D(); private dirs: Array<{ text: string; u: number; w: number }> = [];
  private zen: Pt = [0, 0]; private bodies: Array<{ kind: 'sun' | 'moon' | 'planet'; i: number; name: string; u: number; w: number; up: boolean }> = [];
  private ups = new Map<number, boolean>();
  /** 这一回画的亮星占着的地方：名字避开 */
  private bright: number[] = [];
  private dpr = 1; private raf = 0; private anim: { from: View; to: View; c: Pt; t0: number; ms: number; mode: Mode } | null = null;
  private fling: { vx: number; vy: number; t: number } | null = null;
  private fingers = new Map<number, Finger>(); private moved = false; private twist = 0; private twisting = false; private trail: Array<{ x: number; y: number; t: number }> = [];
  private lastTap = { x: 0, y: 0, t: 0 };
  private widths = new Map<string, number>(); private asked = new Set<string>(); private want = new Set<string>();
  private kai = `${FONT}, "Kaiti SC", STKaiti, KaiTi, serif`;
  private col = { ink: '#1b1c1e', paper: '#efefed', mark: '#b0392b', night: false };
  private toneTill = 0;
  private off: Array<() => void> = [];
  private last: ChartState = { mode: 'now', in: true, out: true };

  constructor(private canvas: HTMLCanvasElement, private on: { pick(s: Sel | null): void; state(s: ChartState): void }) {
    this.ctx = canvas.getContext('2d')!;
    const stage = canvas.parentElement ?? canvas, ro = new ResizeObserver(() => this.measure());
    ro.observe(stage); this.off.push(() => ro.disconnect());
    // 昼夜交替：颜色要变一阵（base.css 里 1.8 秒），这一阵跟着重画
    const mo = new MutationObserver(() => { this.toneTill = performance.now() + 2000; this.tone(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tone'] }); this.off.push(() => mo.disconnect());
    this.bind();
    this.measure();
    if (typeof window !== 'undefined') (window as unknown as Record<string, unknown>).__starchart = this;   // 给自动测试用
  }
  dispose() {
    cancelAnimationFrame(this.raf); this.raf = 0;
    for (const f of this.off) f();
    this.off = [];
    const w = window as unknown as Record<string, unknown>;
    if (w.__starchart === this) delete w.__starchart;
  }

  // —— 天与取景 ——
  /** 此刻的天（钟点变了就换）、观星时认得的星官 */
  setSky(now: SkyNow, seen: ReadonlySet<string>) {
    const was = this.now ? this.lst : null;
    this.now = now; this.seen = new Set(seen);
    this.lst = raOf(appT(now.M, [0, 0, 1]));
    // 放大着看的时候时辰在走：星不动，让地平走（不然正看着的那几颗自己转开了）
    if (was != null && this.mode === 'free') this.view = { ...this.view, turn: wrap(this.view.turn + was - this.lst) };
    const hor = new Path2D(), pts: Pt[] = [];
    for (let a = 0; a <= 360; a += 2) { const [u, w] = at(appT(now.M, [Math.sin(a * D2R), 0, -Math.cos(a * D2R)])), r = Math.hypot(u, w) || 1, k = Math.min(1, r) / r; pts.push([u * k, w * k]); }
    pts.forEach((p, i) => { if (i) hor.lineTo(p[0], p[1]); else hor.moveTo(p[0], p[1]); });
    hor.closePath();
    this.hor = hor;
    const below = new Path2D(); below.arc(0, 0, 1.004, 0, Math.PI * 2); below.addPath(hor); this.below = below;
    this.dirs = DIRS.map(([text, a]) => { const [u, w] = at(appT(now.M, [Math.sin(a * D2R), 0, -Math.cos(a * D2R)])); return { text, u, w }; });
    this.zen = at(appT(now.M, [0, 1, 0]));
    const up = (v: ArrayLike<number>) => app(now.M, v)[1] > 0, put = (kind: 'sun' | 'moon' | 'planet', i: number, name: string, v: V3) => { const [u, w] = at(v); return { kind, i, name, u, w, up: up(v) }; };
    this.bodies = [put('sun', 0, '日', now.sun), put('moon', 0, '月', now.moon), ...now.planets.map((p, i) => (p.mag < 3 ? put('planet', i, p.name, p.dir) : null)).filter((b): b is NonNullable<typeof b> => !!b)]
      .filter((b) => Math.hypot(b.u, b.w) < 1 && (b.kind === 'planet' || b.up));
    this.ups = new Map(this.g.asts.map((a) => [a.i, up(a.dir)]));
    if (!this.anim && this.fingers.size === 0 && this.mode !== 'free') this.view = this.home(this.mode);
    this.draw();
  }
  /** 「此刻」「全图」在这块台子上该怎么摆 */
  home(mode: Mode): View { return mode === 'all' ? fitAll(this.box, this.pad) : fitSky(this.box, this.pad, REACH); }
  get lim(): [number, number] { return limits(this.box, this.pad, SPAN); }
  /** 一度占几个像素 */
  get ppd() { return this.view.R / SPAN; }

  private measure() {
    const el = this.canvas.parentElement ?? this.canvas, w = el.clientWidth, h = el.clientHeight;
    if (w < 2 || h < 2) return;
    const c: Pt = middle(this.box, this.pad), q = toChart(this.view, this.lst, c[0], c[1]), first = this.box.w <= 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(6e6 / (w * h)));
    if (!first && w === this.box.w && h === this.box.h && dpr === this.dpr) return;
    this.box = { w, h }; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.anim = null; this.fling = null;
    if (first || this.mode !== 'free') this.view = this.home(this.mode);
    else { const [lo, hi] = this.lim; this.view = clampView(pin({ ...this.view, R: clamp(this.view.R, lo, hi) }, this.lst, q, middle(this.box, this.pad)), this.box, this.pad); }
    this.tone();
    // 画布换了大小就清空了：当场画上，不等下一帧
    this.paint();
    this.tell();
  }
  /** 四边让出多少变了（小卡多高、键在哪） */
  setPad(p: Pad) {
    const o = this.pad;
    if (o.t === p.t && o.r === p.r && o.b === p.b && o.l === p.l) return;
    this.pad = p;
    if (this.mode !== 'free' && !this.anim) this.view = this.home(this.mode);
    this.draw();
  }

  setBlocks(b: Array<[number, number, number, number]>) { this.blocks = b; this.draw(); }

  go(mode: 'now' | 'all') { this.fly(this.home(mode), mode); }
  /** 以当中为准放大、缩小（＋、－） */
  step(k: number, p: Pt = middle(this.box, this.pad)) {
    const base = this.anim?.to ?? this.view, to = clampView(zoomAt(base, this.lst, k, p, this.lim), this.box, this.pad);
    this.fly(to, to.R <= this.lim[0] * 1.001 ? 'all' : 'free', 260);
  }
  /** 把镜头推到一个星官跟前：它占台子的四成来宽；free 是台子里没被小卡挡着的那一截 */
  near(i: number, cover = 0) {
    const a = this.g.asts.find((x) => x.i === i);
    if (!a) return;
    const [lo, hi] = this.lim, h = this.box.h - cover, side = Math.min(this.box.w, h), R = a.rad < 1e-5 ? clamp(8 * SPAN, lo, hi) : clamp((0.36 * side) / Math.max(a.rad, 0.012), Math.max(lo, Math.min(hi, 5.5 * SPAN)), hi);
    this.fly(clampView(pin({ ...this.view, R }, this.lst, [a.u, a.w], [this.box.w / 2, h / 2]), this.box, this.pad), 'free', 620);
  }
  /** 选中了哪一个；cover 是底下的小卡挡住多高：挡着它了就往上让 */
  select(s: Sel | null, cover = 0) {
    this.sel = s;
    if (s && cover > 0) {
      const p = this.where(s), v = this.anim?.to ?? this.view;
      if (p) {
        const [, y] = toScreen(v, this.lst, p[0], p[1]), edge = this.box.h - cover - 26;
        if (y > edge) this.fly({ ...v, y: v.y - (y - Math.max(60, (this.box.h - cover) * 0.5)) }, 'free', 360);
      }
    }
    this.draw();
  }
  private where(s: Sel): Pt | null {
    if (s.kind === 'planet') { const b = this.bodies.find((x) => x.kind === 'planet' && x.i === s.i); return b ? [b.u, b.w] : null; }
    if (s.star != null) return [this.g.u[s.star], this.g.w[s.star]];
    const a = this.g.asts.find((x) => x.i === s.i);
    return a ? [a.u, a.w] : null;
  }
  private fly(to: View, mode: Mode, ms = 480) {
    this.fling = null;
    const from = { ...this.view, turn: wrap(this.view.turn - to.turn) + to.turn };
    const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calm || ms <= 0) { this.view = to; this.mode = mode; this.anim = null; } else this.anim = { from, to, c: middle(this.box, this.pad), t0: performance.now(), ms, mode };
    this.mode = mode;
    this.tell(to);
    this.draw();
  }
  private tell(v: View = this.view) {
    const [lo, hi] = this.lim, s: ChartState = { mode: this.mode, in: v.R < hi * 0.999, out: v.R > lo * 1.001 };
    if (s.mode !== this.last.mode || s.in !== this.last.in || s.out !== this.last.out) { this.last = s; this.on.state(s); }
  }

  // —— 手势 ——
  private bind() {
    const c = this.canvas, add = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => { c.addEventListener(k, f, o); this.off.push(() => c.removeEventListener(k, f, o)); };
    const pos = (e: { clientX: number; clientY: number }): Pt => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const set = (v: View) => { this.view = clampView(v, this.box, this.pad); this.mode = this.view.R <= this.lim[0] * 1.001 && Math.abs(wrap(this.view.turn)) < 1e-3 ? 'all' : 'free'; this.tell(); this.draw(); };
    add('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button > 0) return;
      const [x, y] = pos(e);
      try { c.setPointerCapture(e.pointerId); } catch { /* 合成的事件抓不住，无妨 */ }
      this.anim = null; this.fling = null;
      if (this.fingers.size === 0) { this.moved = false; this.trail = []; }
      if (this.fingers.size === 1) { this.twist = 0; this.twisting = false; this.moved = true; }
      this.fingers.set(e.pointerId, { x, y, x0: x, y0: y, t0: e.timeStamp });
    });
    add('pointermove', (e) => {
      const f = this.fingers.get(e.pointerId);
      if (!f) return;
      const [x, y] = pos(e), px = f.x, py = f.y;
      if (this.fingers.size >= 2) {
        const ids = [...this.fingers.keys()].slice(0, 2);
        if (!ids.includes(e.pointerId)) { f.x = x; f.y = y; return; }
        const [A, B] = ids.map((i) => this.fingers.get(i)!), a0: Pt = [A.x, A.y], b0: Pt = [B.x, B.y];
        f.x = x; f.y = y;
        const a1: Pt = [A.x, A.y], b1: Pt = [B.x, B.y];
        // 开合时手指难免带一点转：转过十来度才算真要转
        if (!this.twisting) { this.twist += between(a0, b0, a1, b1); if (Math.abs(this.twist) > 12 * D2R) this.twisting = true; }
        set(pinch(this.view, this.lst, a0, b0, a1, b1, this.lim, this.twisting));
        return;
      }
      f.x = x; f.y = y;
      if (!this.moved && Math.hypot(x - f.x0, y - f.y0) < (e.pointerType === 'mouse' ? 3 : 8)) return;
      this.moved = true;
      const v = this.view;
      if (e.shiftKey || v.R <= this.lim[0] * 1.02) {
        // 全图上、或按着 Shift：绕着北极转
        set({ ...v, turn: v.turn - wrap(Math.atan2(y - v.y, x - v.x) - Math.atan2(py - v.y, px - v.x)) });
      } else {
        this.trail.push({ x, y, t: e.timeStamp }); if (this.trail.length > 8) this.trail.shift();
        set({ ...v, x: v.x + x - px, y: v.y + y - py });
      }
    });
    const end = (e: PointerEvent, ok: boolean) => {
      const f = this.fingers.get(e.pointerId);
      if (!f) return;
      this.fingers.delete(e.pointerId);
      // 两指松开一指：剩下的那一指接着拖，从它此刻的地方算起
      for (const r of this.fingers.values()) { r.x0 = r.x; r.y0 = r.y; }
      this.trail = this.fingers.size ? [] : this.trail;
      if (this.fingers.size || !ok) return;
      if (!this.moved) {
        if (e.timeStamp - f.t0 > 600) return;
        const t = this.lastTap;
        if (e.timeStamp - t.t < 320 && Math.hypot(f.x - t.x, f.y - t.y) < 28) { this.lastTap = { x: 0, y: 0, t: 0 }; this.step(this.view.R >= this.lim[1] * 0.98 ? this.lim[0] / this.view.R : 2, [f.x, f.y]); return; }
        this.lastTap = { x: f.x, y: f.y, t: e.timeStamp };
        this.on.pick(this.pick(f.x, f.y, e.pointerType !== 'mouse'));
        return;
      }
      // 松手前一小会儿挪得多快：带一点惯性
      const a = this.trail.find((p) => e.timeStamp - p.t < 140), b = this.trail[this.trail.length - 1];
      if (a && b && b.t > a.t && e.timeStamp - b.t < 80) {
        const vx = (b.x - a.x) / (b.t - a.t), vy = (b.y - a.y) / (b.t - a.t);
        if (Math.hypot(vx, vy) > 0.25) { this.fling = { vx, vy, t: performance.now() }; this.draw(); }
      }
    };
    add('pointerup', (e) => end(e, true));
    add('pointercancel', (e) => end(e, false));
    add('wheel', (e) => {
      e.preventDefault();
      const [x, y] = pos(e), d = e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 300 : 1);
      this.anim = null; this.fling = null;
      // 触控板上两指开合也是滚轮，带着 ctrlKey，一下只有几个像素
      set(zoomAt(this.view, this.lst, Math.exp(-clamp(d, -240, 240) * (e.ctrlKey ? 0.011 : 0.0021)), [x, y], this.lim));
    }, { passive: false });
    // iPhone 自己的放大手势：整页跟着放大就乱了
    for (const k of ['gesturestart', 'gesturechange'] as const) { const f = (e: Event) => e.preventDefault(); c.addEventListener(k, f, { passive: false }); this.off.push(() => c.removeEventListener(k, f)); }
  }
  /** 方向键挪、＋ － 放大缩小、0 回到此刻。用上了返回 true */
  key(k: string): boolean {
    const d = 70, mv: Record<string, Pt> = { ArrowLeft: [d, 0], ArrowRight: [-d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
    if (k === '+' || k === '=') this.step(1.6);
    else if (k === '-' || k === '_') this.step(1 / 1.6);
    else if (k === '0') this.go('now');
    else if (mv[k]) { const b = this.anim?.to ?? this.view; this.fly(clampView({ ...b, x: b.x + mv[k][0], y: b.y + mv[k][1] }, this.box, this.pad), 'free', 200); } else return false;
    return true;
  }

  /** 屏上这一点是哪一颗星、哪一个星官、哪一颗行星。只认画得出来的 */
  pick(px: number, py: number, touch: boolean): Sel | null {
    const v = this.view, g = this.g, S = this.data.stars, tol = touch ? 24 : 14, [qu, qw] = toChart(v, this.lst, px, py);
    if (Math.hypot(qu, qw) > 1 + tol / v.R) return null;
    const dist = (u: number, w: number) => Math.hypot(u - qu, w - qw) * v.R;
    for (const b of this.bodies) if (b.kind === 'planet' && dist(b.u, b.w) < tol * 0.9) return { kind: 'planet', i: b.i };
    // 星：近的、亮的先；只看属于哪个星官的
    const lim = magAt(this.ppd);
    let best = -1, bs = Infinity;
    for (let i = 0; i < S.n && S.mag[i] <= lim; i++) {
      const d = dist(g.u[i], g.w[i]);
      if (d > tol || !this.data.byStar.has(i)) continue;
      const score = d / tol + 0.07 * (S.mag[i] - 2);
      if (score < bs) { bs = score; best = i; }
    }
    // 正点在一颗星上，就是那颗星；不然点在写着的名字上，就是那个名字；再不然才是附近的星
    if (best < 0 || dist(g.u[best], g.w[best]) > 7) for (const n of this.shown) if (n.sel && px >= n.box[0] - 3 && px <= n.box[2] + 3 && py >= n.box[1] - 3 && py <= n.box[3] + 3) return n.sel;
    if (best >= 0) { const as = this.data.byStar.get(best)!, a = as.find((i) => this.data.asterisms[i].segs.includes(best)) ?? as[0]; return { kind: 'star', i: a, star: best }; }
    // 连线
    const r = Math.hypot(qu, qw), dec = (90 - r * SPAN) * D2R, ra = Math.atan2(qw, qu), p: V3 = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
    let hit = -1, hd = ((tol * 0.6) / v.R) * SPAN * D2R;
    for (const a of this.data.asterisms) for (let k = 0; k + 1 < a.segs.length; k += 2) { const A = a.segs[k] * 3, B = a.segs[k + 1] * 3, d = segDist(p, S.dir.subarray(A, A + 3), S.dir.subarray(B, B + 3)); if (d < hd) { hd = d; hit = a.i; } }
    return hit >= 0 ? { kind: 'ast', i: hit } : null;
  }

  // —— 画 ——
  draw() { if (!this.raf) this.raf = requestAnimationFrame(this.tick); }
  private tick = (t: number) => {
    this.raf = 0;
    const a = this.anim;
    if (a) {
      const k = clamp((performance.now() - a.t0) / a.ms, 0, 1), e = 1 - Math.pow(1 - k, 3);
      this.view = blend(a.from, a.to, this.lst, a.c, e);
      if (k >= 1) { this.anim = null; this.view = a.to; this.mode = a.mode; this.tell(); }
    } else if (this.fling) {
      const f = this.fling, now = performance.now(), dt = Math.min(48, now - f.t), k = Math.exp(-dt / 160);
      f.t = now;
      const v = clampView({ ...this.view, x: this.view.x + f.vx * dt, y: this.view.y + f.vy * dt }, this.box, this.pad);
      // 碰着边了、慢下来了就停（头一帧可能只隔了一点点，不算）
      if ((dt > 4 && Math.hypot(v.x - this.view.x, v.y - this.view.y) < 0.05) || Math.hypot(f.vx, f.vy) < 0.03) this.fling = null;
      this.view = v; f.vx *= k; f.vy *= k;
    }
    if (t < this.toneTill) this.tone();
    this.paint();
    if (this.anim || this.fling || t < this.toneTill) this.draw();
    else this.fetchGlyphs();
  };
  private tone() {
    const cs = getComputedStyle(this.canvas), v = (k: string, d: string) => cs.getPropertyValue(k).trim() || d;
    this.col = { ink: v('--ink', '#1b1c1e'), paper: v('--paper', '#efefed'), mark: v('--mark', '#b0392b'), night: document.documentElement.dataset.tone === 'night' };
    this.kai = v('--kai', this.kai);
    this.draw();
  }
  /** 字体是一片一片按字下的：写过的名字里还没下来的，停下来以后去要，到了重画 */
  private fetchGlyphs() {
    if (!this.want.size || typeof document === 'undefined' || !document.fonts?.load) return;
    const text = [...this.want].join('');
    this.want.clear();
    void document.fonts.load(`16px ${FONT}`, text).then(() => { this.widths.clear(); this.draw(); }).catch(() => { /* 没下来就用系统的楷体 */ });
  }
  private width(text: string, size: number): number {
    const k = `${size}|${text}`;
    let w = this.widths.get(k);
    if (w == null) {
      w = this.ctx.measureText(text).width; this.widths.set(k, w);
      for (const ch of text) if (!this.asked.has(ch)) { this.asked.add(ch); this.want.add(ch); }
    }
    return w;
  }

  private paint() {
    if (!this.now || this.box.w < 2) return;
    const t0 = performance.now(), { ctx, g, view: v, box, dpr, col, lst } = this, S = this.data.stars;
    const L = lst + v.turn, s = Math.sin(L), c = Math.cos(L), ppd = v.R / SPAN, px = 1 / v.R, big = Math.min(box.w, box.h) >= 560;
    const flat = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const chart = () => ctx.setTransform(dpr * v.R * s, dpr * v.R * c, -dpr * v.R * c, dpr * v.R * s, dpr * v.x, dpr * v.y);
    const X = (u: number, w: number) => v.x + v.R * (u * s - w * c), Y = (u: number, w: number) => v.y + v.R * (u * c + w * s);
    const near = clamp((ppd - 1.6) / 3, 0, 1);   // 全图是 0，放大到一度四五个像素是 1
    this.shown = [];
    flat(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, box.w, box.h);

    // 圆图的底、银河
    ctx.save(); chart();
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = col.ink; ctx.globalAlpha = col.night ? 0.05 : 0.04; ctx.fillRect(-1, -1, 2, 2);
    ctx.strokeStyle = col.ink; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let deg = 25; deg > 3; deg -= 2.75) { ctx.lineWidth = deg / SPAN; ctx.globalAlpha = 0.0135; ctx.stroke(g.han); }
    // 宿界、中天线、内规、赤道
    ctx.lineCap = 'butt';
    ctx.lineWidth = 0.8 * px; ctx.globalAlpha = 0.17; ctx.stroke(g.xiu);
    ctx.globalAlpha = 0.3; ctx.setLineDash([2 * px, 5 * px]);
    ctx.beginPath(); ctx.moveTo(-INNER * Math.cos(lst), -INNER * Math.sin(lst)); ctx.lineTo(Math.cos(lst), Math.sin(lst)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = px; ctx.globalAlpha = 0.36;
    ctx.beginPath(); ctx.arc(0, 0, INNER, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.46; ctx.beginPath(); ctx.arc(0, 0, 90 / SPAN, 0, Math.PI * 2); ctx.stroke();
    // 黄道
    ctx.strokeStyle = col.mark; ctx.lineWidth = 1.15 * px; ctx.globalAlpha = 0.62; ctx.setLineDash([6 * px, 5 * px]); ctx.stroke(g.ecl); ctx.setLineDash([]);
    // 连线：二十八宿、三垣与常说起的几个深一些，别的全图上淡，放大了一样清楚
    ctx.strokeStyle = col.ink; ctx.lineCap = 'round';
    ctx.lineWidth = (0.8 + 0.3 * near) * px; ctx.globalAlpha = 0.24 + 0.3 * near; ctx.stroke(g.minor);
    ctx.lineWidth = (1 + 0.35 * near) * px; ctx.globalAlpha = 0.6; ctx.stroke(g.major);
    ctx.restore();

    // 星：由亮到暗，到这一倍数画得到的为止；快到头的几颗淡一些（放大时一颗颗显出来，不是忽然蹦出来）
    flat();
    ctx.fillStyle = col.ink;
    const lim = magAt(ppd);
    this.bright = [];
    let bucket = -1;
    const flush = () => { if (bucket >= 0) ctx.fill(); };
    for (let i = 0; i < S.n && S.mag[i] <= lim; i++) {
      const u = g.u[i], w = g.w[i];
      if (u * u + w * w > 1) continue;
      const x = X(u, w), y = Y(u, w);
      if (x < -8 || y < -8 || x > box.w + 8 || y > box.h + 8) continue;
      const r = Math.round(dotAt(S.mag[i], ppd) * 4), a = lim >= 6 ? 3 : Math.min(3, Math.ceil(((lim - S.mag[i]) / 0.45) * 3)), b = r * 4 + a;
      if (b !== bucket) { flush(); bucket = b; ctx.beginPath(); ctx.globalAlpha = 0.28 + 0.21 * a; }
      ctx.moveTo(x + r / 4, y); ctx.arc(x, y, r / 4, 0, Math.PI * 2);
      if (r >= 8) this.bright.push(x, y, r / 4);
    }
    flush();
    if (ppd > 2.2) {
      ctx.beginPath(); ctx.globalAlpha = 0.5;
      for (const i of g.ends) { if (S.mag[i] <= lim) continue; const x = X(g.u[i], g.w[i]), y = Y(g.u[i], g.w[i]); if (x < 0 || y < 0 || x > box.w || y > box.h) continue; ctx.moveTo(x + 1, y); ctx.arc(x, y, 1, 0, Math.PI * 2); }
      ctx.fill();
    }

    // 地平以下的淡下去；地平一圈、外规两道
    ctx.save(); chart();
    ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = 0.6; ctx.fill(this.below, 'evenodd');
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = col.ink; ctx.globalAlpha = 0.62; ctx.lineWidth = 1.2 * px; ctx.setLineDash([1.5 * px, 4 * px]); ctx.lineCap = 'round'; ctx.stroke(this.hor); ctx.setLineDash([]);
    ctx.lineWidth = 1.6 * px; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 0.8 * px; ctx.globalAlpha = 0.4; ctx.beginPath(); ctx.arc(0, 0, 1 + 4 * px, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // 选中的那一个：连线、星都添朱
    const sel = this.sel, hi = sel && sel.kind !== 'planet' ? this.data.asterisms[sel.i] : null;
    if (hi) {
      ctx.save(); chart();
      ctx.strokeStyle = col.mark; ctx.lineWidth = 2 * px; ctx.lineCap = 'round'; ctx.globalAlpha = 0.95; ctx.beginPath();
      for (let k = 0; k + 1 < hi.segs.length; k += 2) { const A = hi.segs[k], B = hi.segs[k + 1]; if (Math.hypot(g.u[A], g.w[A]) > 1 || Math.hypot(g.u[B], g.w[B]) > 1) continue; ctx.moveTo(g.u[A], g.w[A]); ctx.lineTo(g.u[B], g.w[B]); }
      ctx.stroke(); ctx.restore();
      ctx.fillStyle = col.mark; ctx.globalAlpha = 1; ctx.beginPath();
      for (const i of hi.stars) { if (Math.hypot(g.u[i], g.w[i]) > 1) continue; const x = X(g.u[i], g.w[i]), y = Y(g.u[i], g.w[i]), r = Math.max(1.8, dotAt(S.mag[i], ppd)); ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }
      ctx.fill();
    }
    const spot = sel ? this.where(sel) : null;
    if (sel && spot && (sel.kind === 'planet' || sel.star != null)) {
      ctx.strokeStyle = col.mark; ctx.globalAlpha = 0.8; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(X(...spot), Y(...spot), 12, 0, Math.PI * 2); ctx.stroke();
    }
    // 天顶的小十字、北极一点
    const zx = X(...this.zen), zy = Y(...this.zen);
    ctx.strokeStyle = col.ink; ctx.globalAlpha = 0.75; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(zx - 5, zy); ctx.lineTo(zx + 5, zy); ctx.moveTo(zx, zy - 5); ctx.lineTo(zx, zy + 5); ctx.stroke();
    ctx.fillStyle = col.mark; ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(v.x, v.y, 2.4, 0, Math.PI * 2); ctx.fill();
    // 日月五星
    for (const b of this.bodies) {
      const x = X(b.u, b.w), y = Y(b.u, b.w), r = b.kind === 'planet' ? 4.2 : 7;
      ctx.globalAlpha = b.up ? 1 : 0.45; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      if (b.kind === 'sun') { ctx.fillStyle = col.mark; ctx.fill(); } else { ctx.fillStyle = col.paper; ctx.fill(); ctx.strokeStyle = b.kind === 'moon' ? col.ink : col.mark; ctx.lineWidth = 1.4; ctx.stroke(); }
    }

    this.labels(X, Y, ppd, big, hi);
    this.overview(big);
    ctx.globalAlpha = 1;
    this.painted++; this.cost += (performance.now() - t0 - this.cost) * (this.painted < 4 ? 1 : 0.2);
  }

  /** 写名字：要紧的先写，后写的碰着先写的就换个位置，换不开就不写 */
  private labels(X: (u: number, w: number) => number, Y: (u: number, w: number) => number, ppd: number, big: boolean, hi: { i: number; name: string; stars: number[] } | null) {
    const { ctx, g, box, col, view: v } = this, S = this.data.stars, base = big ? 14 : 12.5, taken: number[] = [];
    const block = (l: number, t: number, r: number, b: number) => { taken.push(l, t, r, b); };
    const dots: number[] = [], clear = (a: number[], l: number, t: number, r: number, b: number) => { for (let i = 0; i < a.length; i += 4) if (l < a[i + 2] && r > a[i] && t < a[i + 3] && b > a[i + 1]) return false; return true; };
    // 亮星：寻常的名字让开它；要紧的（三垣二十八宿、北斗……）让不开就压上去，不能不写
    let must = true;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    let font = 0;
    /** gap 是字与字之间添的空；spots 是几个可以放的位置（离那一点多远，ax 是靠哪一边：−1 在左、0 居中、1 在右） */
    const put = (text: string, x: number, y: number, size: number, color: string, alpha: number, spots: Array<[number, number, number]>, sel?: Sel, gap = 0): boolean => {
      if (x < -60 || y < -30 || x > box.w + 60 || y > box.h + 30) return false;
      if (font !== size) { font = size; ctx.font = `${size}px ${this.kai}`; }
      const w = this.width(text, size) + gap * (text.length - 1), h = size * 1.12;
      for (let n = 0; n < spots.length * (must ? 2 : 1); n++) {
        const [dx, dy, ax] = spots[n % spots.length], cx = x + dx + (ax * w) / 2, cy = y + dy, l = cx - w / 2, t = cy - h / 2;
        if (l < 2 || l + w > box.w - 2 || t < 2 || t + h > box.h - 2 || !clear(taken, l - 2, t - 1, l + w + 2, t + h + 1) || (n < spots.length && !clear(dots, l, t, l + w, t + h))) continue;
        block(l - 2, t - 1, l + w + 2, t + h + 1);
        ctx.globalAlpha = alpha * 0.86; ctx.strokeStyle = col.paper; ctx.lineWidth = 3.4;
        const each = (f: (ch: string, x: number) => void) => { if (!gap) { f(text, cx); return; } let at = l; for (const ch of text) { const cw = this.width(ch, size); f(ch, at + cw / 2); at += cw + gap; } };
        each((ch, at) => ctx.strokeText(ch, at, cy));
        ctx.globalAlpha = alpha; ctx.fillStyle = color;
        each((ch, at) => ctx.fillText(ch, at, cy));
        this.shown.push({ text, size, box: [l, t, l + w, t + h], sel });
        return true;
      }
      return false;
    };
    const round = (r: number): Array<[number, number, number]> => [[0, -r, 0], [0, r, 0], [r, 0, 1], [-r, 0, -1]];
    // 键、小卡、右上角的小图、日月五星占着的地方先让开
    for (const b of this.blocks) block(...b);
    for (let i = 0; i < this.bright.length; i += 3) { const [x, y, r] = [this.bright[i], this.bright[i + 1], this.bright[i + 2] - 0.5]; dots.push(x - r, y - r, x + r, y + r); }
    if (this.mini(big)) { const m = this.mini(big)!; block(m.x - m.r - 6, m.y - m.r - 6, m.x + m.r + 6, m.y + m.r + 6); }
    for (const b of this.bodies) { const x = X(b.u, b.w), y = Y(b.u, b.w), r = b.kind === 'planet' ? 5 : 8; block(x - r, y - r, x + r, y + r); }

    // 选中的
    const sel = this.sel;
    if (hi) {
      if (sel?.kind === 'star' && sel.star != null) { const nm = this.data.starName(sel.star); if (nm && nm !== hi.name) put(nm, X(g.u[sel.star], g.w[sel.star]), Y(g.u[sel.star], g.w[sel.star]), base + 1, col.mark, 1, [[16, 0, 1], [-16, 0, -1], [0, -20, 0], [0, 20, 0]]); }
      const a = g.asts.find((x) => x.i === hi.i);
      if (a) put(a.name, X(a.u, a.w), Y(a.u, a.w), base + 4, col.mark, 1, [...round(16), ...round(26), ...round(40)], { kind: 'ast', i: a.i });
      if (ppd > 2.6) for (const i of hi.stars) { const nm = this.data.starName(i); if (nm && i !== (sel?.kind === 'star' ? sel.star : -1) && nm !== hi.name && Math.hypot(g.u[i], g.w[i]) < 1) put(nm, X(g.u[i], g.w[i]), Y(g.u[i], g.w[i]), base, col.mark, 0.92, [[9, 0, 1], [-9, 0, -1], [0, -12, 0], [0, 12, 0]], { kind: 'star', i: hi.i, star: i }); }
    }
    for (const b of this.bodies) put(b.name, X(b.u, b.w), Y(b.u, b.w), base + (b.kind === 'planet' ? 0 : 1), b.kind === 'moon' ? col.ink : col.mark, b.up ? 1 : 0.55, [[b.kind === 'planet' ? 8 : 11, 0, 1], [b.kind === 'planet' ? -8 : -11, 0, -1], [0, -15, 0], [0, 15, 0]], b.kind === 'planet' ? { kind: 'planet', i: b.i } : undefined);
    // 地平上的四方（放大些再写四隅）：写在圈外，从天顶往外推一点
    const zx = X(...this.zen), zy = Y(...this.zen);
    this.dirs.forEach((d, k) => {
      if (k > 3 && ppd < 2) return;
      const x = X(d.u, d.w), y = Y(d.u, d.w), l = Math.hypot(x - zx, y - zy) || 1, o = k > 3 ? 18 : 14;
      put(d.text, x, y, k > 3 ? base : base + 2, col.ink, k > 3 ? 0.72 : 0.95, [[((x - zx) / l) * o, ((y - zy) / l) * o, 0], [(-(x - zx) / l) * o, (-(y - zy) / l) * o, 0]]);
    });
    const dim = (i: number, a: number) => (this.ups.get(i) === false ? a * 0.5 : a);
    // 三垣、二十八宿、常说起的、认得的
    for (const y of g.yuan) put(y.name, X(y.u, y.w), Y(y.u, y.w), base + 5, col.ink, 0.6, [[0, 0, 0], [0, 22, 0], [0, -22, 0], [40, 0, 0], [-40, 0, 0]], undefined, base * 0.45);
    const r0 = clamp(5 + ppd * 1.6, 8, 16);
    for (const a of g.asts) if (a.kind === 0 && a.i !== hi?.i) put(ppd > 4 ? a.name : a.name.slice(0, -1), X(a.u, a.w), Y(a.u, a.w), base + 1.5, col.mark, dim(a.i, 1), [...round(r0), ...round(r0 * 1.8)], { kind: 'ast', i: a.i });
    for (const a of g.asts) if (a.kind === 1 && a.i !== hi?.i) put(a.name, X(a.u, a.w), Y(a.u, a.w), base, col.ink, dim(a.i, 0.92), [...round(r0), ...round(r0 * 1.8)], { kind: 'ast', i: a.i });
    for (const a of g.asts) if (a.kind === 2 && a.i !== hi?.i && this.seen.has(a.name)) put(a.name, X(a.u, a.w), Y(a.u, a.w), base, col.ink, dim(a.i, 0.92), round(r0), { kind: 'ast', i: a.i });
    put('天顶', zx, zy, base, col.ink, 0.7, [[8, 0, 1], [-8, 0, -1]]);
    must = false;
    // 再近：别的星官（先写占地方大的），再一颗颗星（先写册子里有一句话的、亮的）
    if (ppd > 2.4) for (const a of g.asts) if (a.kind === 2 && a.i !== hi?.i && !this.seen.has(a.name) && (ppd > 3.6 || a.rad * v.R > 12)) put(a.name, X(a.u, a.w), Y(a.u, a.w), base, col.ink, dim(a.i, 0.78), round(r0), { kind: 'ast', i: a.i });
    if (ppd > 3) {
      const lim = magAt(ppd) - (ppd > 9 ? 0.3 : ppd > 6.5 ? 1.2 : 2.4);
      for (const n of g.named) {
        if ((!n.known && S.mag[n.i] > lim) || (n.extra && ppd < 15) || hi?.stars.includes(n.i)) continue;
        // 一颗星就是一个星官的（老人、天狼），名字已经写过了
        const of = this.data.byStar.get(n.i)?.[0];
        if (of != null && this.data.asterisms[of].name === n.name) continue;
        put(n.name, X(g.u[n.i], g.w[n.i]), Y(g.u[n.i], g.w[n.i]), Math.max(12, base - 1), col.ink, 0.66, [[8, 0, 1], [-8, 0, -1], [0, 12, 0], [0, -12, 0]], of != null ? { kind: 'star', i: of, star: n.i } : undefined);
      }
    }
    // 几道圆叫什么：写在左上那一头
    for (const [text, r, deg, color] of [['内规', INNER, 205, col.ink], ['赤道', 90 / SPAN, 222, col.ink], ['外规', 1, 232, col.ink]] as const) {
      const a = deg * D2R; put(text, v.x + v.R * r * Math.cos(a), v.y + v.R * r * Math.sin(a), Math.max(12, base - 1.5), color, 0.62, [[0, 0, 0], [0, -14, 0], [0, 14, 0]]);
    }
  }

  /** 放大以后右上角的小圆图在哪、多大；看得见一大半天的时候不出 */
  private mini(big: boolean): { x: number; y: number; r: number } | null {
    if (this.view.R < fitAll(this.box, this.pad).R * 1.9) return null;
    const r = big ? 40 : 28;
    return { x: this.box.w - r - 14, y: r + 14, r };
  }
  /** 小圆图：此刻看的是哪一块 */
  private overview(big: boolean) {
    const m = this.mini(big);
    if (!m) return;
    const { ctx, view: v, box, col, dpr } = this, L = this.lst + v.turn, s = Math.sin(L), c = Math.cos(L), k = m.r / v.R;
    ctx.save();
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.globalAlpha = 0.9; ctx.fillStyle = col.paper; ctx.fill();
    ctx.globalAlpha = 0.6; ctx.strokeStyle = col.ink; ctx.lineWidth = 1; ctx.stroke(); ctx.clip();
    ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.arc(m.x, m.y, (m.r * 90) / SPAN, 0, Math.PI * 2); ctx.stroke();
    ctx.setTransform(dpr * m.r * s, dpr * m.r * c, -dpr * m.r * c, dpr * m.r * s, dpr * m.x, dpr * m.y);
    ctx.globalAlpha = 0.08; ctx.fillStyle = col.ink; ctx.fill(this.hor);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 0.95; ctx.strokeStyle = col.mark; ctx.lineWidth = 1.4;
    ctx.strokeRect(m.x - v.x * k, m.y - v.y * k, box.w * k, box.h * k);
    ctx.restore();
  }
}
