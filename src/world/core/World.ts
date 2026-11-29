/**
 * 画面的底座：渲染器、画法（ink/painter.ts 的四步）、主循环、画质档位、指针输入。
 * 园里的一切（天时、屋舍、草木、人、活动）都挂在它上面，各自登记一个每帧调用的函数。
 */
import * as THREE from 'three';
import { U } from '../ink/ink';
import { Painter } from '../ink/painter';
import { Beat, Pace, ladder, type Level } from './pace';

export type Tier = 'low' | 'mid' | 'high';
export interface Quality {
  tier: Tier;
  /** 像素比上限 */
  dpr: number;
  /** 多重采样数（点叶点花的软边也靠它） */
  msaa: number;
  /** 笔触图集尺寸倍率 */
  tex: number;
  /** 树、草、花等的数量倍率 */
  density: number;
  mobile: boolean;
}

export function detectQuality(force?: string | null): Quality {
  const nav = typeof navigator !== 'undefined' ? navigator : ({} as Navigator);
  const ua = nav.userAgent ?? '';
  const mobile = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(ua) || ((nav.maxTouchPoints ?? 0) > 1 && Math.min(screen.width, screen.height) < 900);
  const cores = nav.hardwareConcurrency ?? 4;
  // 手机（2026-11-26 起，用户要手机上的人一进来就是高档）：一律用电脑那一档进园——两倍清晰度、全尺寸的笔触图集、地面一样细，
  //   只是草木九成。哪台撑不住，core/pace.ts 那架梯子自己调（先在六十帧里降像素，再改稳稳的三十帧），
  //   并记住这台设备稳在哪一级，下回从那里起。
  //   「声与画」里选「清晰」：手机上到 2.5 倍（三倍屏上再清楚一层，更烫一些）；选「省电」是最低一档（1.5 倍、三十帧、图集四分之三、草木一半）
  let tier: Tier = mobile ? 'high' : cores >= 8 ? 'high' : 'mid';
  if (force === 'low' || force === 'mid' || force === 'high') tier = force;
  const T: Record<Tier, Omit<Quality, 'tier' | 'mobile'>> = {
    low: { dpr: mobile ? 1.5 : 1.25, msaa: 4, tex: mobile ? 0.75 : 0.5, density: 0.5 },
    mid: { dpr: mobile ? 1.75 : 1.5, msaa: 4, tex: 1, density: 0.75 },
    high: { dpr: mobile && force === 'high' ? 2.5 : 2, msaa: 4, tex: 1, density: mobile ? 0.9 : 1 },
  };
  return { tier, mobile, ...T[tier] };
}

/** 这台设备稳在梯子的哪一级（只跟设备走，不进存档） */
const PACE_KEY = 'anlewo:pace:v1';
/** 显存不够、画布在眼前被收走过：往后（五天内）像素比、多重采样至多到哪里 */
const ROOF_KEY = 'anlewo:pace:roof';
/** 回到前台多久以后被收走，才算是显存不够（手机切到后台久了，回来时也会收走，那不算） */
const SEEN = 5000;

export interface Pointer { id: number; x: number; y: number; nx: number; ny: number; dx: number; dy: number; down: boolean; t0: number; x0: number; y0: number; moved: number; type: string }
export interface InputHandler {
  down?(p: Pointer, e: PointerEvent): void;
  move?(p: Pointer, e: PointerEvent): void;
  up?(p: Pointer, e: PointerEvent): void;
  /** 没怎么动、很快抬起：一次轻点 */
  tap?(p: Pointer, e: PointerEvent): void;
  /** 鼠标没按下时的移动 */
  hover?(p: Pointer, e: PointerEvent): void;
  wheel?(dy: number, e: WheelEvent): void;
}

function readRoof(): { dpr: number; msaa: number } | null {
  try {
    const o = JSON.parse(localStorage.getItem(ROOF_KEY) ?? 'null') as { dpr?: number; msaa?: number; at?: number } | null;
    if (o && o.dpr! >= 1 && o.msaa! >= 1 && Date.now() - (o.at ?? 0) < 5 * 864e5) return { dpr: o.dpr!, msaa: o.msaa! };
  } catch { /* 读不到就当没有 */ }
  return null;
}

export class World {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(38, 1, 0.3, 16000);
  painter: Painter;
  quality: Quality;
  /** 每帧调用的函数（dt 秒，t 自开始的秒数） */
  tick: Array<(dt: number, t: number) => void> = [];
  /** 渲染前（主画面之前）要先画的东西 */
  pre: Array<(r: THREE.WebGLRenderer) => void> = [];
  input: InputHandler | null = null;
  time = 0;
  /** 整幅淡成一片雾色（0…1，转场用） */
  fade = 0;
  /** 帧率上限（0 不限）。静坐、打盹时降到 30 省电 */
  fpsCap = 0;
  /** 最近的平均帧耗时（毫秒） */
  frameMs = 16;
  size = new THREE.Vector2(1, 1);
  /** 头几帧各花了多久（[逻辑, 绘制] 毫秒）：看启动时卡在哪 */
  first: Array<[number, number]> = [];
  private raf = 0; /** 上一回动笔、上一回被叫到是什么时候 */ private last = 0; private lastRaf = 0; private running = false;
  private dprNow: number;
  /** 清晰度与帧率的起落；屏幕一拍多长 */
  pace: Pace;
  private beat = new Beat();
  /** 要重新量画布：下一帧动笔之前再改（见 askResize） */
  private sizeDirty = false;
  /** 显存不够时压下来的上限 */
  private roof: { dpr: number; msaa: number } | null = null;
  /** 显卡的画布此刻被系统收走了（见 guardContext）；收走好一阵还没要回来时叫一声 */
  lost = false;
  onLost: (() => void) | null = null;
  private ptr = new Map<number, Pointer>();
  private ro: ResizeObserver;
  onResize: Array<(w: number, h: number) => void> = [];

  constructor(public canvas: HTMLCanvasElement, q: Quality) {
    this.quality = q;
    // 多重采样在画法自己的那两张图上做；画布本身不要抗锯齿、不要深度
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false, depth: false });
    const r = this.renderer;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.info.autoReset = false;
    r.setClearColor(U.uPaper.value, 1);
    this.roof = readRoof();
    this.pace = this.makePace();
    this.dprNow = this.pace.level.dpr;
    r.setPixelRatio(this.dprNow);
    this.painter = new Painter(r, q.msaa);
    this.painter.setSamples(this.pace.level.msaa);
    this.camera.position.set(0, 1.7, 30);
    this.scene.add(this.camera);
    // 一帧要画三四回（设色、罩染……），物件的位置只在动笔前统一算一回（render 里），不让每回都从头算一遍
    this.scene.matrixWorldAutoUpdate = false;
    this.ro = new ResizeObserver(() => this.askResize());
    this.ro.observe(canvas.parentElement ?? canvas);
    this.resize();
    this.bind();
    this.settleOnRotate();
    this.guardContext();
  }

  /**
   * 画布该换尺寸了（容器变了：地址栏收放、转屏；清晰度变了）。不能当场换：一换尺寸画布就清空，而这一帧多半已经画完了，
   * 屏上就闪一下空白。记下来，等下一帧动笔之前再换，换完接着就画。还没开始画的时候（开场前）当场换。
   */
  askResize() {
    if (!this.running) { this.resize(); return; }
    const el = this.canvas.parentElement ?? this.canvas;
    if (el.clientWidth !== this.size.x || el.clientHeight !== this.size.y) this.sizeDirty = true;
  }
  /** 当场换画布的尺寸（换完要接着画，不然是空的；平时用 askResize） */
  resize() {
    this.sizeDirty = false;
    const el = this.canvas.parentElement ?? this.canvas;
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    this.size.set(w, h);
    // 一样大就不碰它（给画布同一个数也会把它清空）；像素比与尺寸一次换好，画布只重开一回
    const bw = Math.floor(w * this.dprNow), bh = Math.floor(h * this.dprNow);
    if (this.canvas.width !== bw || this.canvas.height !== bh || this.renderer.getPixelRatio() !== this.dprNow) this.renderer.setDrawingBufferSize(w, h, this.dprNow);
    this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    for (const f of this.onResize) f(w, h);
  }

  /**
   * 手机转屏（横竖）、浏览器的地址栏收放之后：iPhone 的 Safari 与微信里的网页有时尺寸晚到几百毫秒才对，
   * 页面还可能被留在一个滚动过的位置上——这时按下去的地方与看到的东西对不上。
   * 所以这几种事一来，先把滚动归零，再隔一阵量一次画布，量到一秒多以后（只排一串，后来的盖过先前的）。
   */
  private settleTimers: number[] = [];
  private settleOnRotate() {
    if (typeof window === 'undefined') return;
    const settle = () => {
      try { if (window.scrollX || window.scrollY) window.scrollTo(0, 0); } catch { /* 无妨 */ }
      const el = this.canvas.parentElement ?? this.canvas;
      if (Math.abs(el.clientWidth - this.size.x) > 0.5 || Math.abs(el.clientHeight - this.size.y) > 0.5) this.askResize();
    };
    const burst = () => {
      for (const t of this.settleTimers) clearTimeout(t);
      settle();
      this.settleTimers = [80, 250, 500, 900, 1500].map((ms) => window.setTimeout(settle, ms));
    };
    window.addEventListener('orientationchange', burst);
    window.addEventListener('resize', burst);
    window.visualViewport?.addEventListener('resize', burst);
    window.visualViewport?.addEventListener('scroll', burst);
    screen.orientation?.addEventListener?.('change', burst);
  }

  /**
   * 清晰度与帧率的那架梯子（core/pace.ts），按这一档画质、这块屏排好；这台设备上回稳在哪一级，就从哪一级起
   *（存在本机，五天内、同一架梯子才算；上回是被系统锁在三十帧的不算数，还从最高处起）。
   */
  private makePace(from0 = false): Pace {
    const q = this.quality, roof = this.roof, cap = Math.min(window.devicePixelRatio || 1, q.dpr, roof?.dpr ?? Infinity);
    const levels: Level[] = ladder({ cap, mobile: q.mobile, msaa: Math.min(q.msaa, roof?.msaa ?? Infinity), saver: q.mobile && q.tier === 'low' });
    const sig = levels.map((l) => `${l.dpr}/${l.fps}/${l.msaa}`).join(' ');
    let start = 0;
    if (!from0) try {
      const o = JSON.parse(localStorage.getItem(PACE_KEY) ?? 'null') as { sig?: string; i?: number; at?: number } | null;
      if (o?.sig === sig && Number.isInteger(o.i) && Date.now() - (o.at ?? 0) < 5 * 864e5) start = o.i as number;
    } catch { /* 读不到就从头来 */ }
    return new Pace({
      levels, mobile: q.mobile, start,
      settled: (i, locked) => { try { localStorage.setItem(PACE_KEY, JSON.stringify({ sig, i: locked ? 0 : i, at: Date.now() })); } catch { /* 存不下就算了 */ } },
    }, performance.now());
  }
  /** 照梯子的这一级来：多重采样、像素比都在下一帧动笔前换 */
  private take(l: Level) {
    this.painter.setSamples(l.msaa);
    if (l.dpr !== this.dprNow) { this.dprNow = l.dpr; if (this.running) this.sizeDirty = true; else this.resize(); }
  }
  /**
   * 显卡的画布会被系统收走（显存吃紧、切到后台久了）：three.js 自己会要回来、把画重新铺上，这一阵人看到的是一片白。
   * 手机上，人正看着时被收走的，多半是显存不够：照原样铺回来很快又会被收走，就是一闪一闪。所以比那一级再省一档，
   * 往后（五天内）也不画到它上头去。过了几秒还要不回来（浏览器不肯再给），就叫一声 onLost，告诉人重新打开。
   */
  private guardContext() {
    let seen = document.hidden ? Infinity : performance.now(), short = false, timer = 0;
    document.addEventListener('visibilitychange', () => { seen = document.hidden ? Infinity : performance.now(); });
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
      short = this.quality.mobile && performance.now() - seen > SEEN;
      clearInterval(timer);
      timer = window.setInterval(() => { if (!document.hidden) this.onLost?.(); }, 6000);
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      clearInterval(timer);
      this.pace.resume(performance.now());
      if (short) this.spare();
      short = false;
    });
  }
  /** 显存不够：上限压到比此刻这一级再省一档（先减多重采样，再减像素，到一倍为止），记在本机 */
  private spare() {
    const l = this.pace.level;
    if (l.msaa <= 2 && l.dpr <= 1) return;
    this.roof = { dpr: l.msaa > 2 ? l.dpr : Math.max(1, Math.round(l.dpr * 88) / 100), msaa: Math.min(2, l.msaa) };
    try { localStorage.setItem(ROOF_KEY, JSON.stringify({ ...this.roof, at: Date.now() })); } catch { /* 存不下就算了 */ }
    const p = this.makePace(true);
    if (l.fps) p.i = Math.max(0, p.levels.findIndex((v) => v.fps === l.fps));
    this.pace = p;
    this.take(p.level);
  }
  /** 「声与画」里选了画质：换一架梯子，从最高一级起（草木、笔触图集要重开一回才跟着换）；人自己选的，先前压下来的上限也放开 */
  setQuality(q: Quality) {
    this.quality = { ...this.quality, dpr: q.dpr, tier: q.tier };
    this.roof = null;
    try { localStorage.removeItem(ROOF_KEY); } catch { /* 无妨 */ }
    this.pace = this.makePace(true);
    this.take(this.pace.level);
  }
  /** 此刻的像素比；一秒大约画几帧（「声与画」里写着，有人说卡时好对照） */
  get pixelRatio() { return this.dprNow; }
  get fps() { return Math.round(1000 / Math.max(1, this.frameMs)); }
  /** 两回动笔之间至少隔多久（毫秒，0 不限）：做静的事自己要的、梯子那一级要的；手机上一百二十赫兹的屏按六十帧画，省一半 */
  private gap() {
    const q = this.quality, f = this.pace.level.fps;
    let g = this.fpsCap > 0 ? 1000 / this.fpsCap : 0;
    if (f) g = Math.max(g, 1000 / f);
    if (q.mobile && this.beat.ms < 9.5) g = Math.max(g, 1000 / 60);
    return g;
  }

  private frame = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    this.beat.push(now - this.lastRaf); this.lastRaf = now;
    const since = now - this.last, gap = this.gap();
    // 差不到半拍就算到了（不然总是多等一拍）
    if (gap > 0 && since < gap - Math.min(4, this.beat.ms * 0.45)) return;
    this.last = now;
    const dt = Math.max(0, Math.min(0.1, since / 1000));
    // 画布要换尺寸：这时换，换完这一帧接着就画（画完了再换，屏上会闪一下空白）
    if (this.sizeDirty) this.resize();
    this.time += dt;
    U.uTime.value = this.time;
    const t0 = this.first.length < 4 ? performance.now() : 0;
    for (const f of this.tick) f(dt, this.time);
    const t1 = this.first.length < 4 ? performance.now() : 0;
    this.render();
    if (this.first.length < 4) this.first.push([Math.round(t1 - t0), Math.round(performance.now() - t1)]);
    if (since < 250) this.frameMs += (since - this.frameMs) * 0.05;
    // 做静的事自己锁着帧的时候、画布被收走的时候不看快慢
    if (this.fpsCap > 0 || this.lost) this.pace.resume(now);
    else { const l = this.pace.frame(since, now); if (l) this.take(l); }
  };

  /** 上一帧画了多少三角形、多少次绘制 */
  stats = { tris: 0, calls: 0 };
  render() {
    const r = this.renderer;
    this.stats.tris = r.info.render.triangles; this.stats.calls = r.info.render.calls;
    r.info.reset();
    for (const f of this.pre) f(r);
    this.scene.updateMatrixWorld();
    this.painter.fade = this.fade;
    this.painter.render(this.scene, this.camera);
  }

  /** 开场前把着色器都编好 */
  compile() { return this.painter.compile(this.scene, this.camera); }

  start() { if (this.running) return; this.running = true; this.last = this.lastRaf = performance.now(); this.pace.resume(this.last); this.raf = requestAnimationFrame(this.frame); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }

  // —— 指针 ——
  private bind() {
    const c = this.canvas;
    c.style.touchAction = 'none';
    const mk = (e: PointerEvent): Pointer => {
      const b = c.getBoundingClientRect();
      const x = e.clientX - b.left, y = e.clientY - b.top;
      return { id: e.pointerId, x, y, nx: (x / b.width) * 2 - 1, ny: -(y / b.height) * 2 + 1, dx: 0, dy: 0, down: true, t0: performance.now(), x0: x, y0: y, moved: 0, type: e.pointerType };
    };
    const upd = (p: Pointer, e: PointerEvent) => {
      const b = c.getBoundingClientRect();
      const x = e.clientX - b.left, y = e.clientY - b.top;
      p.dx = x - p.x; p.dy = y - p.y; p.x = x; p.y = y; p.nx = (x / b.width) * 2 - 1; p.ny = -(y / b.height) * 2 + 1;
      p.moved += Math.hypot(p.dx, p.dy);
    };
    c.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const p = mk(e); this.ptr.set(e.pointerId, p);
      try { c.setPointerCapture(e.pointerId); } catch { /* 无妨 */ }
      this.input?.down?.(p, e);
    });
    c.addEventListener('pointermove', (e) => {
      const p = this.ptr.get(e.pointerId);
      if (p) { upd(p, e); this.input?.move?.(p, e); }
      else if (e.pointerType === 'mouse') { const h = mk(e); h.down = false; this.input?.hover?.(h, e); }
    });
    const end = (e: PointerEvent) => {
      const p = this.ptr.get(e.pointerId);
      if (!p) return;
      upd(p, e); p.down = false; this.ptr.delete(e.pointerId);
      this.input?.up?.(p, e);
      if (e.type === 'pointerup' && p.moved < 10 && performance.now() - p.t0 < 450) this.input?.tap?.(p, e);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    // 手指一碰画面就把系统自己的手势（选字、放大镜、双击放大、长按的菜单）拦下：指针事件照常来
    c.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    c.addEventListener('wheel', (e) => { this.input?.wheel?.(e.deltaY, e); }, { passive: true });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  get pointers() { return this.ptr; }

  /** 屏幕上的一点（-1…1）射出去的线 */
  ray(nx: number, ny: number, out = new THREE.Raycaster()): THREE.Raycaster {
    out.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    return out;
  }

  dispose() {
    this.stop(); this.ro.disconnect();
    this.painter.dispose();
    this.renderer.dispose();
  }
}
