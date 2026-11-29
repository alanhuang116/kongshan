/**
 * 学堂讲卦的钟点（只有数）。
 *
 *   一讲的几段：聚（先生走来、孩子们回席、来人抢座）→ 讲（六句，一句一停）→ 问（三题，一题一段）→ 散（看这一回谁答得好）。
 *   同游（屋里另有人）：钟上每逢整十分（:00、:10、:20……）开讲一回——谁都拿自己这边的钟算「此刻在哪一格」，
 *     同一格就是同一讲（讲哪一卦、问哪三题也由这一格定），用不着谁发话。
 *   独游：白天走到村塾前、站下来，就开讲；讲完歇三分钟（没来听的歇十分钟），再来才讲下一回（时辰停着也一样）。
 *
 *   只在白天讲，夜里不讲（2026-11-28 用户定的）：辰时（七点）起，申时末（十七点半）止，日落得早的季节（冬天十七点）日落就止。
 *   「白天」看各人自己画里的钟点：随园中天时的人看的是同一个，于是人人都一样；自己拨了天时的，自己画里是白天就跟着同一格听，是夜里就不听。
 *   开讲以前先算好：照画里此刻时辰走得多快，这一讲从头到尾都在白天，才开（litStep）——不会讲着讲着天黑了。
 *   讲着的时候真到了该散的时候（自己把时辰拨到了晚上、拨快了），就散，这边不再讲。
 */
import type { Season } from '../../env/atmos';
import { clockAt, monthOfYmd, seasonOfMonth } from '../../env/months';
import { SUN } from '../../../data/folk';

/** 各段多长（秒）：聚、一句、一题、散 */
export const T = { gather: 36, line: 7.5, ask: 15, show: 18 } as const;
/** 一讲讲几句（lesson.ts 的 linesOf 给六句） */
export const LINES_N = 6;
/** 一讲连问答一共多久（秒） */
export const DUR = T.gather + LINES_N * T.line + 3 * T.ask + T.show;
/** 同游时隔多久一讲（毫秒） */
export const SLOT_MIN = 10;
export const SLOT_MS = SLOT_MIN * 60000;
/** 独游时讲完歇多久才讲下一回（毫秒） */
export const SOLO_REST_MS = 3 * 60000;
/** 独游时讲了一回人却没来听（只是从村塾前走过、站了站）：歇十分钟 */
export const SOLO_IDLE_MS = 10 * 60000;
/** 讲卦的钟点：辰时（七点）起，最晚申时末（十七点半） */
export const LECTURE_FROM = 7, LECTURE_TO = 17.5;
/** 那一季几点散：申时末；日落更早的（冬天十七点）日落就散 */
export const lectureEnd = (s: Season) => Math.min(LECTURE_TO, SUN[s][1]);
/** 那一刻（几点、哪一季）是不是讲卦的钟点 */
export const dayHour = (h: number, s: Season) => h >= LECTURE_FROM && h < lectureEnd(s);

/** 画里此刻：几点、哪一季、一秒走几个钟头（随真的钟点走是 REAL_RATE，时辰停着是 0） */
export interface SkyClock { hour: number; season: Season; rate: number }
/** 随真的钟点走：一秒走几个钟头 */
export const REAL_RATE = 1 / 3600;
/** 时辰流转最慢的一档（「缓」：一个钟头两分钟） */
export const SLOW_RATE = 1 / 120;
/** 某个时区（分钟）的那一刻：几点、哪一季（园中天时就是这么走的） */
export function clockOf(tz: number, ms: number): SkyClock {
  const c = clockAt(tz, ms);
  return { hour: c.hour, season: seasonOfMonth(monthOfYmd(c.y, c.m, c.d)), rate: REAL_RATE };
}
/** 从此刻起再讲 secs 秒，照此刻时辰走得多快，从头到尾都在白天 */
export const fitsDay = (v: SkyClock, secs: number) => dayHour(v.hour, v.season) && v.hour + Math.max(0, secs) * Math.max(0, v.rate) <= lectureEnd(v.season);
/**
 * 这一讲在自己画里讲不讲。先前没在讲的：赶得及在白天讲完才讲；讲着的：真到了该散的时候才散（半路把时辰拨快了，也讲到那时候）。
 * left 是这一讲还剩几秒
 */
export const litStep = (was: boolean, v: SkyClock, left: number) => (was ? dayHour(v.hour, v.season) : fitsDay(v, left));
/** 此刻为什么不讲：early 天亮了、辰时还没到；night 夜里（日落以后、日出以前）；late 今日的讲散了；fast 时辰走得太快，讲不完天就黑了。能讲就是 null */
export type NoLecture = 'early' | 'night' | 'late' | 'fast';
export function whyNot(v: SkyClock, secs = DUR): NoLecture | null {
  if (fitsDay(v, secs)) return null;
  const [rise, set] = SUN[v.season];
  if (v.hour < rise || v.hour >= set) return 'night';
  if (v.hour < LECTURE_FROM) return 'early';
  if (!dayHour(v.hour, v.season)) return 'late';
  // 还是白天、却讲不完：照最慢的一档也讲不完，就是晚了；放慢些就讲得完，就是时辰走得快
  return fitsDay({ ...v, rate: Math.min(v.rate, SLOW_RATE) }, secs) ? 'fast' : 'late';
}

export type Phase =
  | { kind: 'gather'; t: number; t1: number }
  | { kind: 'line'; i: number; t: number; t1: number }
  | { kind: 'ask'; i: number; t: number; t1: number }
  | { kind: 'show'; t: number; t1: number }
  | { kind: 'done'; t: number; t1: number };
/** 开讲后第 t 秒在哪一段（t1 是这一段在第几秒结束）；n 是这一讲有几句 */
export function phaseAt(t: number, n = LINES_N): Phase {
  const g = T.gather, l = g + n * T.line, q = l + 3 * T.ask, s = q + T.show;
  if (t < g) return { kind: 'gather', t, t1: g };
  if (t < l) { const i = Math.floor((t - g) / T.line); return { kind: 'line', i, t, t1: g + (i + 1) * T.line }; }
  if (t < q) { const i = Math.floor((t - l) / T.ask); return { kind: 'ask', i, t, t1: l + (i + 1) * T.ask }; }
  if (t < s) return { kind: 'show', t, t1: s };
  return { kind: 'done', t, t1: Infinity };
}
/** 一讲一共多久（n 句） */
export const durOf = (n = LINES_N) => T.gather + n * T.line + 3 * T.ask + T.show;

/** 此刻在哪一格（同游）：格号与这一格开讲的那一刻（毫秒） */
export function slotOf(now: number): { slot: number; t0: number } {
  const slot = Math.floor(now / SLOT_MS);
  return { slot, t0: slot * SLOT_MS };
}
/** 同游时这一格讲哪一卦（通行本卦序 0…63）：一格一卦，挨着往下讲 */
export const groupGua = (slot: number) => ((slot % 64) + 64) % 64;
/** 同游：此刻这一格的那一讲（格号、开讲的那一刻、讲哪一卦、种子），不管白天夜里；这一格的已经散了：null */
export function slotLecture(now: number, n = LINES_N): { slot: number; t0: number; gua: number; seed: number } | null {
  const { slot, t0 } = slotOf(now);
  if ((now - t0) / 1000 >= durOf(n)) return null;
  return { slot, t0, gua: groupGua(slot), seed: slot };
}
/**
 * 同游、随园中天时：此刻有没有一讲（tz 是园中天时那一位的时区，分钟）。
 * 这一格的讲已经散了、或这一讲不能从头到尾都在园中白天：null
 */
export function groupLecture(now: number, tz: number, n = LINES_N): { slot: number; t0: number; gua: number; seed: number } | null {
  const s = slotLecture(now, n);
  return s && fitsDay(clockOf(tz, s.t0), durOf(n)) ? s : null;
}
/** 同游、随园中天时：下一讲在什么时候（此刻正讲着的不算；夜里找到的是第二天早上那一讲。一天之内找不到给 null） */
export function nextGroup(now: number, tz: number, n = LINES_N): { slot: number; t0: number; gua: number } | null {
  const { slot } = slotOf(now);
  for (let s = slot + 1; s < slot + 1 + (24 * 60) / SLOT_MIN; s++) {
    const t0 = s * SLOT_MS;
    if (fitsDay(clockOf(tz, t0), durOf(n))) return { slot: s, t0, gua: groupGua(s) };
  }
  return null;
}
