/**
 * 清晰度与帧率随快慢起落的那一套（纯数，不碰画面；测在 tests/pace.test.ts）。
 *
 * 一架梯子：每一级是「像素比 · 几倍多重采样 · 一秒几帧」，越往下越省。慢了往下走，稳了一阵再往上试一级。
 *   先把多重采样从四倍减到两倍（像素不变：两倍清晰度上几乎看不出来，显卡却省一成多），再动像素。
 *   手机 —— 先在六十帧里降像素（到一倍半为止，再低字画就糊了）；还撑不住，就改成稳稳的三十帧、像素回到高处：
 *           稳住的三十帧比忽快忽慢的四十帧顺，也清楚；三十帧里再一级级降。「省电」只走三十帧那几级。
 *   电脑 —— 只降像素，不锁帧。
 *
 * 看快慢的是「一扇窗」（一秒多）里两次动笔之间隔多久：掐掉最长的一成（编着色器、收垃圾那一下的顿），取平均。要防的几样：
 *   帧距是屏幕一拍一拍定的（六十赫兹就是 16.7、33.3……），看不出还剩多少余力：往上只能试；试砸了退回来，隔得一回比一回久。
 *   忙闲有起伏（人多的地方、收垃圾）：忙起来只会更慢，所以连着三扇窗都慢才往下走，比快慢也拿前后各三扇窗里最快的那一扇比——忙一阵不算。
 *   降了不见快，就不是像素的事（苹果的低电量模式把网页锁在三十帧；处理器慢）：像素退回去，手机改走三十帧；不为这个一路糊下去。
 *   开场、切回来、刚换了一级以后头一小会儿不算；做静的事（小睡、观物）自己锁帧的时候不看（World 那边停着不喂）。
 */
export interface Level { /** 像素比 */ dpr: number; /** 一秒几帧：0 是跟着屏幕走 */ fps: 0 | 30; /** 几倍多重采样 */ msaa: number }
/** 这一级画一帧大约多重（只用来比两级谁轻多少）：像素 ×（画与勾线 + 多重采样的归并） */
export const weigh = (l: Level) => l.dpr * l.dpr * (0.6 + 0.1 * l.msaa);

/** 手机六十帧里像素最低到几倍；三十帧里最低到几倍；电脑最低到几倍 */
const SHARP = 1.5, FLOOR = 1, DESK = 0.7;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** 排一架梯子。cap：像素比的上限（屏幕有几倍、这一档画质给到几倍，取小的）；msaa：最高处几倍多重采样 */
export function ladder(o: { cap: number; mobile: boolean; msaa?: number; /** 省电：只走三十帧 */ saver?: boolean }): Level[] {
  const out: Level[] = [], top4 = o.msaa ?? 4, less = Math.min(2, top4);
  const add = (dpr: number, fps: 0 | 30, msaa: number) => { const l = { dpr: r2(dpr), fps, msaa }, p = out[out.length - 1]; if (!p || p.dpr !== l.dpr || p.fps !== l.fps || p.msaa !== l.msaa) out.push(l); };
  if (!o.mobile) {
    add(o.cap, 0, top4);
    for (let d = o.cap; d > DESK - 0.02; d *= 0.85) add(d, 0, less);
    return out;
  }
  if (!o.saver) {
    add(o.cap, 0, top4);
    for (let d = o.cap; d > SHARP - 0.02; d *= 0.88) add(d, 0, less);
  }
  // 三十帧那几级从（至多两倍的）高处起：比六十帧的最后一级省，却清楚得多
  const top = Math.min(o.cap, 2);
  for (let d = top; d > Math.min(FLOOR, top) - 0.02; d *= 0.87) add(d, 30, less);
  if (out[out.length - 1].dpr > FLOOR + 0.05) add(Math.min(top, FLOOR), 30, less);
  return out;
}

export interface PaceOpts {
  levels: Level[];
  mobile: boolean;
  /** 从第几级起（上回这台设备稳在哪一级） */ start?: number;
  /** 在一级上稳住了一阵（记下来，下回从这里起）；locked：是被系统锁在三十帧的，不是撑不住 */ settled?: (i: number, locked: boolean) => void;
}

/** 一扇窗至少多长（毫秒）、至少几帧；换了一级、切回来以后先等多久；稳住多久算「稳在这一级」 */
const WIN = 1100, WIN_N = 16, SETTLE = 450, RESUME = 900, KEEP = 15000;
/** 往上试之前要稳多久：同一种帧率里、从三十帧试六十帧；试砸一回乘几倍、至多等多久 */
const UP = 14000, LIFT = 45000, AGAIN = 3, UP_MAX = 600000;
/** 往下走了不见快：多久之内不再为这个往下走（每一回加倍）；认准了不是像素的事（被锁着、慢在处理器上）：至少这么久 */
const HOLD = 60000, LOCK = 120000;
/** 省下来的至少要有「按这两级差多重该省的」几成，才算真的快了（帧距起伏大的设备上，一两成可能只是碰巧） */
const REAL = 0.35;

type Phase = 'watch' | 'judge' | 'probe';
export class Pace {
  levels: Level[];
  i: number;
  /** 换过几回级（测试、读数看） */ moves = 0;
  /** 最近一扇窗的平均帧距（毫秒） */ ms = 0;
  /** 此刻在三十帧里，是因为系统锁着（或慢在处理器上），不是像素撑不住 */ locked = false;
  private mobile: boolean;
  private settled?: PaceOpts['settled'];
  private win: number[] = []; private sum = 0;
  private skip: number;
  private phase: Phase = 'watch';
  /** 换级之前在哪一级、那时多慢（judge、probe 用） */
  private from = 0; private m0 = 0;
  /** 上一回降级前后比出来的：一帧里有多少随像素走（每一份 weigh 几毫秒）、有多少不随（处理器、顶点） */
  private fit: { k: number; base: number } | null = null;
  /** 在这一级上最近三扇窗各是多少 */ private hist: number[] = [];
  /** 连着几扇窗都慢 */ private run = 0;
  /** 降了真的快了、可还是慢：不再等，接着降 */ private more = false;
  private okT = 0; private okN = 0; private badN = 0; private stay = 0; private saved = -1;
  private holdTill = 0; private hold = HOLD;
  /** 每一级往上试之前要稳多久（试砸了就变长） */
  private wait = new Map<number, number>();
  /** 被锁在三十帧之前在哪一级（锁解了就试着回那里） */
  private lockFrom = 0;

  constructor(o: PaceOpts, now = 0) {
    this.levels = o.levels; this.mobile = o.mobile; this.settled = o.settled;
    this.i = Math.max(0, Math.min(o.levels.length - 1, Math.floor(o.start ?? 0)));
    // 开场头两秒在编着色器、传贴图，不算
    this.skip = now + 2200;
  }
  get level(): Level { return this.levels[this.i]; }
  /** 切到后台又回来、做静的事回来：这一阵的帧距不算 */
  resume(now: number) { this.clear(); this.skip = Math.max(this.skip, now + RESUME); }
  private clear() { this.win.length = 0; this.sum = 0; }
  private go(to: number, phase: Phase, now: number): Level | null {
    if (to === this.i) { this.phase = 'watch'; return null; }
    this.i = to; this.phase = phase; this.moves++;
    this.okN = this.badN = this.run = 0; this.more = false; this.okT = this.stay = 0; this.hist = [];
    this.clear(); this.skip = now + SETTLE;
    return this.level;
  }
  private first30() { return this.levels.findIndex((l) => l.fps === 30); }

  /**
   * 画了一帧：ms 是离上一回动笔过了多久，now 是此刻（毫秒）。返回要换到的一级；不用换就是 null。
   * 换了一级（画布要重开）由 World 在下一帧动笔之前做。
   */
  frame(ms: number, now: number): Level | null {
    if (!(ms > 0) || ms > 250) { this.resume(now); return null; }
    if (now < this.skip) return null;
    this.win.push(ms); this.sum += ms;
    if (this.sum < WIN || this.win.length < WIN_N) return null;
    const span = this.sum, a = this.win.slice().sort((x, y) => x - y);
    this.clear();
    // 掐掉最长的一成再平均；拖得久的那些占几成
    const n = Math.max(1, Math.ceil(a.length * 0.9));
    let m = 0; for (let k = 0; k < n; k++) m += a[k]; m /= n;
    this.ms = m;
    this.hist.push(m); if (this.hist.length > 3) this.hist.shift();
    const L = this.level, low = L.fps === 30;
    const long = a.filter((v) => v > (low ? 48 : 26)).length / a.length;
    // 偏慢：约四分之一的帧晚了一拍
    const limit = low ? 38 : 19, slow = m > limit;
    const smooth = low ? m < 34.8 && long < 0.05 : m < 17.8 && long < 0.06;

    if (this.phase === 'probe') {
      // 往上试了一级：看三扇窗，有两扇慢就是没试成；从三十帧试六十帧要更顺
      const lift = this.levels[this.from].fps === 30 && !low;
      if (lift ? m > 19 : slow) this.badN++;
      this.okN++;
      if (this.badN >= 2) {
        const w = this.wait.get(this.from) ?? (lift ? LIFT : UP);
        this.wait.set(this.from, Math.min(UP_MAX, w * AGAIN));
        return this.go(this.from, 'watch', now);
      }
      if (this.okN >= 3) { this.phase = 'watch'; this.okN = this.badN = 0; this.okT = 0; if (lift) this.locked = false; }
      return null;
    }

    if (this.phase === 'judge') {
      const was = this.levels[this.from], cross = was.fps === 0 && low;
      // 从六十帧改成三十帧：不比快慢，只看这一级自己稳不稳（下面照常看）；已经不慢了：降对了
      if (!cross && slow) {
        // 还是慢：看满三扇窗，拿里头最快的一扇和降之前的比——省下来的够不够「该省的」的三分之一多
        if (this.hist.length < 3) return null;
        const m1 = Math.min(...this.hist), gain = 1 - m1 / this.m0, want = Math.max(0.05, REAL * (1 - weigh(L) / weigh(was)));
        const k = Math.max(0, (this.m0 - m1) / (weigh(was) - weigh(L)));
        this.fit = { k, base: m1 - k * weigh(L) };
        if (gain < want) {
          // 降了不见快：不是像素的事。手机上改走三十帧（像素回到高处）；三十帧里、电脑上就退回去，过一阵再看
          const f = this.first30();
          if (this.mobile && !low && f >= 0) { this.locked = true; this.lockFrom = this.from; this.holdTill = now + LOCK; return this.go(f, 'watch', now); }
          this.holdTill = now + this.hold; this.hold = Math.min(UP_MAX, this.hold * 2);
          return this.go(this.from, 'watch', now);
        }
        this.more = true;
      }
      this.phase = 'watch';
    }

    // 一直慢（连着三扇窗都慢）才往下走；已经认准不是像素的事的（locked），要慢上更久
    this.run = slow ? this.run + 1 : 0;
    const always = this.more || this.run >= (this.locked ? 8 : 3);
    if (always && now >= this.holdTill && this.i < this.levels.length - 1) {
      const need = ((low ? 33.4 : 16.7) * 0.95) / m;
      // 按差多少一次走到位（至多三级），但不一步跨过六十帧与三十帧的分界
      let to = this.i + 1;
      while (to - this.i < 3 && to < this.levels.length - 1 && this.levels[to].fps === L.fps && this.levels[to + 1].fps === L.fps && weigh(this.levels[to]) / weigh(L) > need) to++;
      // 换到三十帧：挑一级最清楚又撑得住的（不先跳回最高处再一级级降）。一帧里随像素走的有多少，按上一回降级比出来的算；
      // 没比过就当全随像素走。哪一级都撑不住、降像素又省不了多少的，就留在最清楚的
      if (!low && this.levels[to].fps === 30) {
        const f = this.fit ?? { k: Math.min(...this.hist) / weigh(L), base: 0 }, top = to, end = this.levels.length - 1, cost = (i: number) => f.base + f.k * weigh(this.levels[i]);
        while (to < end && cost(to) > 32) to++;
        if (cost(to) > 32 && cost(top) - cost(end) < 6) to = top;
      }
      this.from = this.i; this.m0 = Math.min(...this.hist);
      return this.go(to, 'judge', now);
    }
    this.stay += span;
    if (this.stay > KEEP && this.saved !== this.i) { this.saved = this.i; this.settled?.(this.i, this.locked); }
    // 顺着就攒时候；不算慢也不算顺的（差一点点）攒得慢一半——降了要是没用，也好有机会试着回去
    if (!slow) {
      this.okT += smooth ? span : span * 0.5;
      // 三十帧里先把像素升到顶，再试六十帧（被锁着的试回锁之前那一级，像素不变）
      const up = this.locked && this.i === this.first30() ? this.lockFrom : this.i - 1;
      if (up >= 0 && up < this.i) {
        const lift = low && this.levels[up].fps === 0;
        if ((smooth || !lift) && this.okT >= (this.wait.get(this.i) ?? (lift ? LIFT : UP))) { this.from = this.i; return this.go(up, 'probe', now); }
      }
    } else this.okT = Math.max(0, this.okT - span);
    return null;
  }
}

/**
 * 屏幕一拍多长（毫秒）：取两次回调间隔里偏短的那一档。卡的时候间隔会变长，所以只往短里改，一扇窗里要有三成以上都这么短才算
 */
export class Beat {
  ms = 1000 / 60;
  private a: number[] = [];
  private set = false;
  push(ms: number) {
    if (!(ms > 3) || ms > 60) return;
    this.a.push(ms);
    if (this.a.length < 40) return;
    this.a.sort((x, y) => x - y);
    const v = this.a[Math.floor(this.a.length * 0.3)];
    this.a.length = 0;
    if (!this.set || v < this.ms) { this.ms = v; this.set = true; }
  }
}
