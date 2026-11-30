// 要两个人玩的（射箭、蹴鞠、斗鸡）此刻跟谁玩（src/world/play/games/hours.ts）：白天村里人陪，天黑了只跟同游的人，没有别人就不玩。
import { describe, expect, it } from 'vitest';
import type { Anlewo } from '../src/world/Anlewo';
import { NIGHT_IN, NIGHT_OUT, companyChoices, companySig, companyWatch, darkNow, darkStep, nightWords, offerNow, offerOf, othersOf } from '../src/world/play/games/hours';
import { Match, type TgLike } from '../src/world/play/games/match';
import { FOLK, SUN, type FolkDef } from '../src/data/folk';

/** 与 env/atmos.ts 一样的夜色（那边连着画法，单元测试里不牵进来） */
const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const nightAt = (h: number, sr: number, ss: number) => (h < 12 ? 1 - sm(sr - 1.1, sr + 0.25, h) : sm(ss + 0.15, ss + 1.5, h));
const world = (night: number) => ({ atmos: { night }, vision: null as Anlewo['vision'] }) as unknown as Anlewo;

describe('跟谁玩', () => {
  it('白天、天黑 × 园里有没有别人', () => {
    expect(offerOf(false, 0)).toBe('folk');
    expect(offerOf(false, 3)).toBe('folk');
    expect(offerOf(true, 0)).toBe('none');
    expect(offerOf(true, 1)).toBe('peers');
  });
  it('天黑、天亮各有各的界：中间照先前的，来回一点点变也不跟着跳', () => {
    expect(NIGHT_OUT).toBeLessThan(NIGHT_IN);
    expect(darkStep(false, 0.49)).toBe(false);
    expect(darkStep(false, 0.5)).toBe(true);
    expect(darkStep(true, 0.45)).toBe(true);
    expect(darkStep(true, 0.4)).toBe(false);
    // 傍晚天色在界上来回抖：只变一回
    let dark = false, flips = 0;
    for (let i = 0; i < 400; i++) { const n = 0.3 + i * 0.001 + 0.04 * Math.sin(i * 1.7), d = darkStep(dark, n); if (d !== dark) flips++; dark = d; }
    expect(dark).toBe(true);
    expect(flips).toBe(1);
  });
  it('跟着四季的日落走：日落后约五十分钟算黑，日出前约二十分钟算亮', () => {
    for (const [sr, ss] of Object.values(SUN)) {
      let dark = false, on = 0, off = 0;
      for (let h = 12; h < 24; h += 1 / 120) { const d = darkStep(dark, nightAt(h, sr, ss)); if (d && !dark) on = h; dark = d; }
      expect(dark).toBe(true);
      for (let h = 0; h < 12; h += 1 / 120) { const d = darkStep(dark, nightAt(h, sr, ss)); if (!d && dark) off = h; dark = d; }
      expect((on - ss) * 60).toBeGreaterThan(45);
      expect((on - ss) * 60).toBeLessThan(55);
      expect((sr - off) * 60).toBeGreaterThan(15);
      expect((sr - off) * 60).toBeLessThan(25);
    }
  });
  it('算黑的时候，陪玩的几位都不在外头做活了（除了听说书）；算亮以前，头一个已经出了门', () => {
    const who = ['carpenter2', 'farmson', 'miller', 'kid2'].map((id) => FOLK.find((f) => f.id === id) as FolkDef);
    expect(who.every(Boolean)).toBe(true);
    for (const [season, [sr, ss]] of Object.entries(SUN)) {
      const steps = who.flatMap((f) => f.plan.filter((p) => p.act && (!p.seasons || p.seasons.includes(season as never)) && p.weather !== 'wet'));
      const dark = ss + 49.5 / 60;
      expect(steps.filter((p) => p.act !== 'listen' && p.from < dark && p.to > dark)).toEqual([]);
      const out = Math.min(...steps.filter((p) => p.from > 3).map((p) => p.from));
      expect(out).toBeLessThan(sr - 20 / 60 + 0.01);
    }
  });
  it('打坐时眼前的天象飞快地转：照坐下以前的', () => {
    const k = world(0.1);
    expect(darkNow(k)).toBe(false);
    k.vision = { hour: null, season: null, stash: { season: 'spring', month: 3, weather: 'clear' } }; k.atmos.night = 1;
    expect(darkNow(k)).toBe(false);
    k.vision = null;
    expect(darkNow(k)).toBe(true);
    // 没连同游：天黑了就没有别人，不玩
    expect(offerNow(k)).toBe('none');
    k.atmos.night = 0.2;
    expect(offerNow(k)).toBe('folk');
  });
  it('园里有几位：连着、认得玩法、报过自己在哪的才算', () => {
    const r = (seen: boolean, o = {}) => ({ id: 1, hidden: false, seen, dist: 300, act: -1, ...o });
    const tg = (canPlay: boolean, ...rs: Array<ReturnType<typeof r>>) => ({ canPlay, remotes: new Map(rs.map((x, i) => [i, x])) }) as unknown as TgLike;
    expect(othersOf(null)).toBe(0);
    expect(othersOf(tg(true))).toBe(0);
    expect(othersOf(tg(false, r(true)))).toBe(0);
    expect(othersOf(tg(true, r(false)))).toBe(0);
    // 再远、正在换处（暂时看不见）的也算在园里
    expect(othersOf(tg(true, r(true), r(false), r(true, { hidden: true })))).toBe(2);
  });
  it('夜里说得清怎么才玩得成', () => {
    expect(nightWords('射箭', 0, [])).toMatch(/须有同游的人才能射箭.*天明再来/);
    expect(nightWords('蹴鞠', 0, ['伊川散人在石桥'])).toMatch(/伊川散人在石桥，走近些便能相邀；或等天明再来/);
    expect(nightWords('斗鸡', 1, ['伊川散人就在不远处'])).toBe('天黑了，夜里只与同游的人斗鸡。');
    // 前面已经说过夜里没有人接着玩：只说怎么再玩
    expect(nightWords('斗鸡', 0, [], true)).toBe('且等同游的人来，或天明再来。');
    expect(nightWords('斗鸡', 1, ['伊川散人就在不远处'], true)).toBe('');
  });
  it('谁可以邀、谁邀着自己、天黑天亮变了：面板才重排', () => {
    const k = world(0), tg = { canPlay: true, myId: 9, remotes: new Map(), label: (x: number) => `游人${x}`, sendGame: () => true, onGame: () => () => {}, onPeer: () => () => {} };
    const m = new Match('cock', 'cock', {}, () => tg as unknown as TgLike), w = companyWatch(k, m);
    // 还没排过面板：不管
    expect(w.step(1)).toBe(false);
    w.mark();
    expect(w.step(1)).toBe(false);
    // 有人走近了：半秒多看一回；没重排以前一直算变了（排的时候与此刻比）
    tg.remotes.set(2, { id: 2, hidden: false, seen: true, dist: 10, act: -1 });
    expect(w.step(0.1)).toBe(false);
    expect(w.step(1)).toBe(true);
    expect(w.step(1)).toBe(true);
    w.mark();
    expect(w.step(1)).toBe(false);
    // 走近几步：还是那一位，不重排
    tg.remotes.get(2).dist = 5;
    expect(w.step(1)).toBe(false);
    m.invite(2);
    expect(w.step(1)).toBe(true);
    w.mark();
    m.inbox = { fr: 3, mid: 5, at: performance.now() };
    expect(w.step(1)).toBe(true);
    // 正邀着自己的那一位不再出「邀」，别人照出
    tg.remotes.set(3, { id: 3, hidden: false, seen: true, dist: 4, act: -1 });
    expect(companyChoices(m, '斗鸡').map((c) => c.id)).toEqual(['accept', 'decline', 'inv:2']);
    const a = companySig(k, m);
    k.atmos.night = 1;
    expect(companySig(k, m)).not.toBe(a);
  });
});
