import { describe, expect, it } from 'vitest';
import { between, blend, clampView, dotAt, fitAll, fitSky, horizonReach, limits, magAt, middle, pin, pinch, toChart, toScreen, wrap, zoomAt, type Box, type Pad, type Pt, type View } from '../src/app/starview';

/** 星图的取景（app/starview.ts）：各种屏上铺得对，放大、两指、转动时手底下那一点不跑 */
const LAT = 34.6, SPAN = 180 - LAT, LST = 2.1;
const REACH = horizonReach(LAT, SPAN);
/** 各种屏上那块台子（手机竖、SE、安卓、横着的手机、平板、电脑），四边让出多少 */
const STAGES: Array<[string, Box, Pad]> = [
  ['iphone', { w: 393, h: 650 }, { t: 60, r: 16, b: 84, l: 16 }], ['se', { w: 375, h: 492 }, { t: 60, r: 16, b: 78, l: 16 }],
  ['android', { w: 360, h: 576 }, { t: 60, r: 16, b: 84, l: 16 }], ['landscape', { w: 485, h: 379 }, { t: 26, r: 26, b: 26, l: 26 }],
  ['pad', { w: 820, h: 1116 }, { t: 60, r: 16, b: 84, l: 16 }], ['pc', { w: 1045, h: 866 }, { t: 34, r: 34, b: 34, l: 34 }], ['big', { w: 1500, h: 1040 }, { t: 34, r: 34, b: 34, l: 34 }],
];
const near = (a: Pt, b: Pt, e = 1e-6) => { expect(Math.abs(a[0] - b[0])).toBeLessThan(e); expect(Math.abs(a[1] - b[1])).toBeLessThan(e); };

describe('图上与屏上', () => {
  const v: View = { R: 320, x: 210, y: 180, turn: 0.4 };
  it('换过去再换回来还是那一点；北极在 (x, y)', () => {
    for (const q of [[0, 0], [0.3, -0.2], [-0.7, 0.6]] as Pt[]) near(toChart(v, LST, ...toScreen(v, LST, ...q)), q, 1e-9);
    near(toScreen(v, LST, 0, 0), [210, 180]);
  });
  it('不转时：中天（赤经等于 lst）朝正下，往东（赤经大）在左', () => {
    const u: View = { R: 100, x: 0, y: 0, turn: 0 };
    near(toScreen(u, LST, Math.cos(LST), Math.sin(LST)), [0, 100]);
    expect(toScreen(u, LST, Math.cos(LST + 0.5), Math.sin(LST + 0.5))[0]).toBeLessThan(0);
  });
  it('pin：让一点落在指定的地方，大小与转的角度不变', () => {
    const p = pin(v, LST, [0.2, 0.5], [33, 44]);
    near(toScreen(p, LST, 0.2, 0.5), [33, 44]);
    expect([p.R, p.turn]).toEqual([v.R, v.turn]);
  });
});

describe('铺满', () => {
  it('地平在图上：南边正到外规，北边到内规，左右各伸出七成半多', () => {
    expect(REACH.down).toBeCloseTo(1, 3);
    expect(REACH.up).toBeCloseTo(LAT / SPAN, 3);
    expect(REACH.side).toBeGreaterThan(0.74); expect(REACH.side).toBeLessThan(0.78);
  });
  for (const [name, box, pad] of STAGES) {
    it(`${name}：全图整张看得见；「此刻」更大，地平以上的上下都在，左右至多出去一点`, () => {
      const all = fitAll(box, pad), sky = fitSky(box, pad, REACH);
      for (const [x, y] of [[all.x - all.R, all.y], [all.x + all.R, all.y], [all.x, all.y - all.R], [all.x, all.y + all.R]]) {
        expect(x).toBeGreaterThanOrEqual(pad.l - 0.01); expect(x).toBeLessThanOrEqual(box.w - pad.r + 0.01);
        expect(y).toBeGreaterThanOrEqual(pad.t - 0.01); expect(y).toBeLessThanOrEqual(box.h - pad.b + 0.01);
      }
      expect(sky.R).toBeGreaterThan(all.R * 1.2);
      expect(sky.y - REACH.up * sky.R).toBeGreaterThanOrEqual(pad.t - 0.01);
      expect(sky.y + REACH.down * sky.R).toBeLessThanOrEqual(box.h - pad.b + 0.01);
      // 正东、正西（北极左右六成二）一定看得见
      expect(sky.x - (90 / SPAN) * sky.R).toBeGreaterThan(6); expect(sky.x + (90 / SPAN) * sky.R).toBeLessThan(box.w - 6);
      expect(2 * REACH.side * sky.R).toBeLessThan(1.2 * box.w);
      // 一打开就读得清：一度至少一个半像素
      expect(sky.R / SPAN).toBeGreaterThan(1.5);
    });
    it(`${name}：两种铺法都不会被「不让图跑丢」挪走`, () => {
      for (const v of [fitAll(box, pad), fitSky(box, pad, REACH)]) { const c = clampView(v, box, pad); near([c.x, c.y], [v.x, v.y], 0.6); }
    });
  }
});

describe('放大、两指、挪', () => {
  const [, box, pad] = STAGES[0], lim = limits(box, pad, SPAN);
  it('最小是全图，最大到一度十六个像素', () => {
    expect(lim[0]).toBeCloseTo(fitAll(box, pad).R, 6);
    expect(lim[1] / SPAN).toBeCloseTo(16, 6);
    const [, b, p] = STAGES[5];
    expect(limits(b, p, SPAN)[1]).toBeGreaterThanOrEqual(fitAll(b, p).R * 4 - 1e-6);
  });
  it('以一点放大：那一点底下的星不动；到头了不再放大', () => {
    const v = fitSky(box, pad, REACH), p: Pt = [120, 333], q = toChart(v, LST, ...p);
    for (const k of [0.8, 1.7, 5, 400]) {
      const z = zoomAt(v, LST, k, p, lim);
      near(toScreen(z, LST, ...q), p, 1e-6);
      expect(z.R).toBeLessThanOrEqual(lim[1] + 1e-9); expect(z.R).toBeGreaterThanOrEqual(lim[0] - 1e-9);
    }
  });
  it('两指：张开一倍放大一倍，当中那一点跟着手走', () => {
    const v = fitSky(box, pad, REACH), a0: Pt = [150, 300], b0: Pt = [250, 300], a1: Pt = [120, 340], b1: Pt = [320, 340], q = toChart(v, LST, 200, 300);
    const z = pinch(v, LST, a0, b0, a1, b1, lim, false);
    expect(z.R / v.R).toBeCloseTo(2, 6); expect(z.turn).toBe(v.turn);
    near(toScreen(z, LST, ...q), [220, 340], 1e-6);
  });
  it('两指往右下拧三十度，图也跟着拧三十度，两指底下的两颗星都还在指头底下', () => {
    const v = fitSky(box, pad, REACH), c: Pt = [200, 320], r = 60, at = (d: number): Pt => [c[0] + r * Math.cos(d), c[1] + r * Math.sin(d)];
    const a0 = at(0.2), b0 = at(0.2 + Math.PI), a1 = at(0.2 + Math.PI / 6), b1 = at(0.2 + Math.PI / 6 + Math.PI);
    expect(between(a0, b0, a1, b1)).toBeCloseTo(Math.PI / 6, 9);
    const qa = toChart(v, LST, ...a0), qb = toChart(v, LST, ...b0), z = pinch(v, LST, a0, b0, a1, b1, lim, true);
    near(toScreen(z, LST, ...qa), a1, 1e-6); near(toScreen(z, LST, ...qb), b1, 1e-6);
  });
  it('不让图跑丢：全图居中；放大了能挪到外规边上的星，又不会整张挪没', () => {
    for (const [, b, p] of STAGES) {
      const all = fitAll(b, p), c = middle(b, p), far = clampView({ ...all, x: 9999, y: -9999 }, b, p);
      near([far.x, far.y], c, 1e-6);
      const R = limits(b, p, SPAN)[1], z = clampView({ R, x: 99999, y: c[1], turn: 0 }, b, p), d = Math.hypot(z.x - c[0], z.y - c[1]);
      // 当中那一点离外规不远（外规边上的星能挪到靠中间），但总还在圆图里
      expect(d).toBeLessThan(R); expect(R - d).toBeLessThan(0.5 * Math.min(b.w, b.h));
    }
  });
});

describe('推过去', () => {
  const [, box, pad] = STAGES[0], c = middle(box, pad);
  it('起点、终点正好；大小匀着变；当中那一点从起处直直走到终处', () => {
    const a = fitAll(box, pad), b: View = pin({ ...a, R: 1500, turn: 0.6 }, LST, [0.3, 0.5], c), s = blend(a, b, LST, c, 0);
    near([s.x, s.y], [a.x, a.y], 1e-6);
    expect(blend(a, b, LST, c, 1)).toEqual(b);
    let last = 0;
    for (let k = 0; k <= 1; k += 0.1) {
      const v = blend(a, b, LST, c, k);
      expect(v.R).toBeCloseTo(a.R * Math.pow(b.R / a.R, k), 6);
      const q = toChart(v, LST, ...c), qa = toChart(a, LST, ...c), along = Math.hypot(q[0] - qa[0], q[1] - qa[1]);
      expect(along).toBeGreaterThanOrEqual(last - 1e-9); last = along;
      // 在起、终两点的连线上
      expect(Math.abs((q[0] - qa[0]) * (0.5 - qa[1]) - (q[1] - qa[1]) * (0.3 - qa[0]))).toBeLessThan(1e-9);
    }
  });
  it('角度化到半圈以内', () => {
    expect(wrap(Math.PI * 2.5)).toBeCloseTo(Math.PI / 2, 9);
    expect(wrap(-Math.PI * 1.5)).toBeCloseTo(Math.PI / 2, 9);
    expect(wrap(0.3)).toBeCloseTo(0.3, 9);
  });
});

describe('画到几等、画多大', () => {
  it('越放大画得越暗，至多六等；全图上至少画到三等半', () => {
    let last = 0;
    for (let p = 1; p <= 16; p += 0.5) { const m = magAt(p); expect(m).toBeGreaterThanOrEqual(last); last = m; expect(m).toBeLessThanOrEqual(6); }
    expect(magAt(1.2)).toBeGreaterThan(3.5); expect(magAt(16)).toBe(6);
  });
  it('亮的画得大，一颗也不小于大半个像素；放大时同一颗不变小', () => {
    for (const p of [1.2, 2, 4, 8, 16]) {
      let last = 99;
      for (let m = -1.5; m <= magAt(p); m += 0.5) { const r = dotAt(m, p); expect(r).toBeLessThanOrEqual(last + 1e-9); last = r; expect(r).toBeGreaterThan(0.7); expect(r).toBeLessThan(6.5); }
    }
    for (const m of [0, 2, 4]) for (let p = 3; p < 16; p++) expect(dotAt(m, p + 1)).toBeGreaterThanOrEqual(dotAt(m, p) - 1e-9);
  });
});
