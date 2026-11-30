import { describe, expect, it } from 'vitest';
import { Beat, Pace, ladder, weigh, type Level } from '../src/world/core/pace';

/**
 * 清晰度与帧率的起落（world/core/pace.ts）：拿几样假的设备跑上十分钟，看它落在哪一级、换了几回。
 * 一台设备：固定的一截（处理器、顶点，毫秒）+ 显卡按那一级有多重（weigh：像素 × 多重采样）要多少；屏幕一拍一拍地出。
 */
interface Dev { base: number; px: number; /** 一阵一阵地忙（处理器上：路过人多的地方、收垃圾）：每隔几秒有一段多这么多毫秒 */ busy?: number; vs?: number; /** 严格按拍（差一点就晚整整一拍）；不然取平均 */ strict?: boolean; /** 系统锁在一秒几帧（低电量模式） */ lock?: number; hitch?: boolean; jitter?: number }
const r0: { i: number | null } = { i: null };
function run(levels: Level[], mobile: boolean, dev: (t: number) => Dev, secs: number, start = 0, on?: (i: number) => void) {
  r0.i = start;
  let now = 0, seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const log: Array<{ t: number; i: number }> = [], settled: Array<[number, boolean]> = [];
  const p = new Pace({ levels, mobile, start, settled: (i, l) => settled.push([i, l]) }, 0);
  let cur = p.level, lastHitch = 0;
  while (now < secs * 1000) {
    const d = dev(now / 1000), vs = d.vs ?? 1000 / 60;
    const cost = d.base + d.px * weigh(cur) + (d.jitter ?? 0) * (rnd() - 0.5) + (d.busy && Math.sin(now / 900) + 0.6 * Math.sin(now / 2300 + 1) > 0.7 ? d.busy : 0);
    let ms = d.strict ? Math.ceil(cost / vs - 0.02) * vs : cost <= vs ? vs : cost;
    ms = Math.max(ms, vs, d.lock ? 1000 / d.lock : 0, cur.fps ? 1000 / cur.fps : 0);
    if (d.hitch && now - lastHitch > 1900) { ms += 140; lastHitch = now; }
    now += ms;
    const l = p.frame(ms, now);
    if (l) { cur = l; log.push({ t: Math.round(now / 100) / 10, i: p.i }); on?.(p.i); }
  }
  return { p, log, settled, at: p.level };
}
const phone = ladder({ cap: 2, mobile: true });

describe('梯子', () => {
  it('手机：先六十帧从上限到一倍半，再三十帧从两倍到一倍；越往下越省', () => {
    const six = phone.filter((l) => l.fps === 0), thirty = phone.filter((l) => l.fps === 30);
    expect(six[0]).toEqual({ dpr: 2, fps: 0, msaa: 4 });
    // 头一步只减多重采样，像素不动
    expect(six[1]).toEqual({ dpr: 2, fps: 0, msaa: 2 });
    expect(Math.min(...six.map((l) => l.dpr))).toBeGreaterThanOrEqual(1.5);
    expect(thirty[0].dpr).toBe(2);
    expect(thirty[thirty.length - 1].dpr).toBeLessThanOrEqual(1.05);
    expect(thirty[thirty.length - 1].dpr).toBeGreaterThanOrEqual(1);
    const load = phone.map((l) => weigh(l) * (l.fps || 60));
    for (let i = 1; i < load.length; i++) expect(load[i]).toBeLessThan(load[i - 1]);
  });
  it('「清晰」到 2.5 倍；「省电」只走三十帧；一倍屏、小上限也排得出来；电脑只降像素到 0.7', () => {
    expect(ladder({ cap: 2.5, mobile: true })[0]).toEqual({ dpr: 2.5, fps: 0, msaa: 4 });
    expect(ladder({ cap: 1.5, mobile: true, saver: true }).every((l) => l.fps === 30)).toBe(true);
    for (const cap of [1, 1.25, 1.5, 3]) for (const mobile of [true, false]) {
      const L = ladder({ cap, mobile });
      expect(L.length).toBeGreaterThan(0);
      expect(L[0].dpr).toBe(cap);
      for (const l of L) expect(l.dpr).toBeGreaterThan(0.65);
    }
    const desk = ladder({ cap: 1, mobile: false });
    expect(desk.every((l) => l.fps === 0)).toBe(true);
    expect(desk[0].msaa).toBe(4); expect(desk[1]).toEqual({ dpr: 1, fps: 0, msaa: 2 });
    expect(desk[desk.length - 1].dpr).toBeGreaterThanOrEqual(0.7);
  });
});

describe('各样设备', () => {
  it('快的手机：十分钟一直在最高一级，一回都不换（偶尔一顿也不换）', () => {
    for (const hitch of [false, true]) {
      const r = run(phone, true, () => ({ base: 4, px: 2, hitch, jitter: 2 }), 600);
      expect(r.at).toEqual(phone[0]);
      expect(r.log.length).toBe(0);
      expect(r.settled[0]).toEqual([0, false]);
    }
  });
  it('中等的手机（两倍时二十四毫秒）：几秒里降到六十帧里撑得住的一级，再往上试几回就不再折腾', () => {
    for (const strict of [false, true]) {
      const r = run(phone, true, () => ({ base: 3, px: 5.2, strict, jitter: 1.5 }), 600);
      expect(r.at.fps).toBe(0);
      expect(r.at.dpr).toBeGreaterThanOrEqual(1.5);
      expect(3 + 5.2 * weigh(r.at)).toBeLessThan(19);
      expect(r.log[0].t).toBeLessThan(8);
      expect(r.log.length).toBeLessThanOrEqual(14);
      // 后五分钟里至多两趟（试上去、退回来）
      expect(r.log.filter((x) => x.t > 300).length).toBeLessThanOrEqual(4);
    }
  });
  it('弱的手机（两倍时六十毫秒）：十二秒内落到稳稳的三十帧，不先跳回最高处', () => {
    const r = run(phone, true, () => ({ base: 8, px: 13, jitter: 2 }), 600);
    expect(r.at.fps).toBe(30);
    expect(8 + 13 * weigh(r.at)).toBeLessThan(38);
    const first = r.log.findIndex((x) => phone[x.i].fps === 30);
    expect(r.log[first].t).toBeLessThan(12);
    expect(8 + 13 * weigh(phone[r.log[first].i])).toBeLessThan(40);
  });
  it('低电量模式锁在三十帧：像素留在最高，走三十帧；解了锁回到六十帧', () => {
    const r = run(phone, true, (t) => ({ base: 4, px: 2, lock: t < 120 ? 30 : undefined }), 120);
    expect(r.at).toEqual({ dpr: 2, fps: 30, msaa: 2 });
    expect(r.p.locked).toBe(true);
    expect(r.log.filter((x) => phone[x.i].dpr < 1.9).length).toBeLessThanOrEqual(2);
    const q = run(phone, true, (t) => ({ base: 4, px: 2, lock: t < 60 ? 30 : undefined }), 600);
    expect(q.at).toEqual(phone[0]);
    expect(q.p.locked).toBe(false);
  });
  it('慢在处理器上的手机（降像素没用）：不一路糊下去，走三十帧、像素在高处', () => {
    const r = run(phone, true, () => ({ base: 26, px: 0.8, jitter: 1.5 }), 600);
    expect(r.at.fps).toBe(30);
    expect(r.at.dpr).toBeGreaterThanOrEqual(1.7);
  });
  it('处理器慢得三十帧也不到：也不糊下去（降了没用就退回来）', () => {
    const r = run(phone, true, () => ({ base: 48, px: 0.5, jitter: 2 }), 600);
    expect(r.at.fps).toBe(30);
    expect(r.at.dpr).toBeGreaterThanOrEqual(1.7);
  });
  it('慢在处理器上、忙闲起伏又很大的手机：不因为碰巧快了一下就糊下去', () => {
    for (const [base, busy] of [[26, 14], [34, 16], [44, 22]]) {
      let blur = 0, all = 0, last = 0;
      const r = run(phone, true, (t) => { all += t - last; if (r0.i != null && phone[r0.i].dpr < 1.6) blur += t - last; last = t; return { base, px: 0.8, busy, jitter: 9 }; }, 600, 0, (i) => { r0.i = i; });
      expect(r.at.dpr).toBeGreaterThanOrEqual(1.7);
      expect(blur / all).toBeLessThan(0.1);
    }
  });
  it('热了以后慢下来：降一级；凉了又回来', () => {
    const r = run(phone, true, (t) => ({ base: 3, px: t > 60 && t < 240 ? 5 : 2.6, jitter: 1 }), 900);
    expect(r.log.some((x) => x.t > 60 && x.t < 72)).toBe(true);
    expect(r.at).toEqual(phone[0]);
  });
  it('高刷的屏（一百二十赫兹，按六十动笔）：不当成慢', () => {
    const r = run(phone, true, () => ({ base: 4, px: 2, vs: 1000 / 60 }), 300);
    expect(r.log.length).toBe(0);
  });
  it('从上回稳住的那一级起：一开场就不卡，不重走一遍', () => {
    const dev = () => ({ base: 3, px: 5.2, jitter: 1 });
    const a = run(phone, true, dev, 120);
    const last = a.settled[a.settled.length - 1][0];
    const b = run(phone, true, dev, 30, last);
    expect(b.log.filter((x) => x.t < 13).length).toBe(0);
    expect(3 + 5.2 * weigh(phone[last])).toBeLessThan(20);
  });
  it('电脑：慢了降像素，不锁帧；三十赫兹的屏（远程桌面）降了没用就退回来', () => {
    const desk = ladder({ cap: 1, mobile: false });
    const a = run(desk, false, () => ({ base: 4, px: 32, jitter: 1 }), 300);
    expect(a.at.fps).toBe(0);
    expect(a.at.dpr).toBeLessThan(0.85);
    expect(4 + 32 * weigh(a.at)).toBeLessThan(19.5);
    const b = run(desk, false, () => ({ base: 4, px: 4, vs: 1000 / 30 }), 300);
    expect(b.at).toEqual(desk[0]);
    expect(b.log.length).toBeLessThanOrEqual(8);
  });
  it('切到后台又回来、编着色器那样的大顿：不算数', () => {
    const p = new Pace({ levels: phone, mobile: true }, 0);
    let now = 5000;
    for (let i = 0; i < 2000; i++) {
      const ms = i % 100 === 0 ? 900 : i % 100 < 12 ? 60 : 1000 / 60;
      now += ms; p.frame(ms, now);
    }
    expect(p.moves).toBe(0);
  });
});

describe('三百台随便配出来的手机，各跑十分钟', () => {
  let sd = 20261129;
  const R = () => { sd = (sd * 48271) % 2147483647; return sd / 2147483647; };
  const devs = Array.from({ length: 300 }, () => ({ base: 4 + 44 * R() ** 1.5, px: 0.2 + 14 * R() ** 2, busy: R() < 0.5 ? 20 * R() : 0, jitter: 8 * R(), strict: R() < 0.5, hitch: R() < 0.3 }));
  const at = (d: { base: number; px: number }, l: Level) => d.base + d.px * weigh(l);
  it('不来回折腾；显卡慢的落到撑得住的一级；慢在处理器上的不糊下去', () => {
    const bad: string[] = [];
    for (const d of devs) {
      let blurT = 0, all = 0, last = 0;
      const stay = phone.map(() => 0);
      const r = run(phone, true, (t) => { if (t > 120) { all += t - last; if (phone[r0.i!].dpr < 1.5) blurT += t - last; } if (t > 300) stay[r0.i!] += t - last; last = t; return d; }, 600, 0, (i) => { r0.i = i; });
      // 看后五分钟里待得最久的那一级（收尾那一刻可能正往上试着）
      const L = phone[stay.indexOf(Math.max(...stay))], limit = L.fps ? 38 : 19, end = phone[phone.length - 1], say = (w: string) => bad.push(`${w} ${JSON.stringify(d)} → ${JSON.stringify(L)}（${r.log.length} 回）`);
      if (r.log.length > 36) say('换得太勤');
      // 像素占大头的：最后这一级（不忙的时候）撑得住，除非已经到底；strict 的屏差一点就晚一拍，放宽一拍
      if (d.px * weigh(phone[0]) > d.base * 1.5 && at(d, L) > limit + (d.strict ? 4 : 1.5) && at(d, L) - at(d, end) > 2) say('撑不住');
      // 像素占得很少的：降了也没用，不该长时间糊着
      if (d.px * weigh(phone[0]) < Math.max(2.5, d.base * 0.12) && blurT / all > 0.15) say(`白糊了 ${Math.round((100 * blurT) / all)}%`);
      // 本来就撑得住最高一级的（连忙的时候也行）：十分钟里一回都不降
      if (at(d, phone[0]) + d.busy + d.jitter / 2 < 16 && !d.hitch && r.log.length) say('撑得住却降了');
    }
    expect(bad.slice(0, 8)).toEqual([]);
  });
});

describe('屏幕一拍多长', () => {
  it('认出一百二十赫兹；一时的卡不会把它改长', () => {
    const b = new Beat();
    for (let i = 0; i < 80; i++) b.push(1000 / 120 + (i % 3) * 0.1);
    expect(b.ms).toBeLessThan(9);
    for (let i = 0; i < 200; i++) b.push(40);
    expect(b.ms).toBeLessThan(9);
  });
  it('六十赫兹的屏上偶尔挤在一起的两下，不会认成高刷', () => {
    const b = new Beat();
    for (let i = 0; i < 400; i++) b.push(i % 10 === 0 ? 7 : i % 10 === 1 ? 26 : 1000 / 60);
    expect(b.ms).toBeGreaterThan(15);
  });
});
