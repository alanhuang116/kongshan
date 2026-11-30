/**
 * 要两个人玩的（射箭、蹴鞠、斗鸡），此刻跟谁玩（2026-11-28 用户定的）：
 *   白天 —— 村里的后生陪你，近处有同游的人也可以邀；
 *   天黑了 —— 村里人都收了工（去槐树下听说书，或回家点灯），不来陪。园里另有同游的人，就只跟他们玩；没有别人，就不玩了。
 * 一局开了就打到底，不因为天黑停下；「再来一局」照那时候的天色算。
 * 夜里对面走了、久不应，没有村里人来接：这一局好好收场，够数的照样记。
 * 骑牛、骑驴是自己骑着走，不在这里（夜里牛就在棚里，照旧能骑）。
 *
 * 天黑没黑看画里的天色（atmos.night，跟着四季的日落走），不看钟点：
 *   暗到一半算黑了——日落后约五十分钟（春 19:01、夏 19:56、秋 18:20、冬 17:50）：地里的人早散了，说书的这时开场（data/folk.ts：日落后 0.8 个钟头），
 *     陪玩的几位（小乙、二郎、柱子、虎子）都不在外头做活了；
 *   亮回四成算天亮——日出前约二十分钟（春 5:40、夏 4:46、秋 5:58、冬 6:40）：挑水的已经出门了。
 *   中间照先前的：天色在那附近一点一点地变，签也不会一出一收地闪。
 */
import { farText, getTogether } from '../../net';
import type { Anlewo } from '../../Anlewo';
import { inboxChoices, inviteChoices, type Match, type TgLike } from './match';

export const NIGHT_IN = 0.5, NIGHT_OUT = 0.4;
/** 天黑了没有（was 是先前算没算黑）：暗到 NIGHT_IN 才算黑了，亮到 NIGHT_OUT 才算亮了 */
export const darkStep = (was: boolean, night: number) => (was ? night > NIGHT_OUT : night >= NIGHT_IN);

/** 跟谁玩：folk 村里人陪（也能邀同游的人）· peers 只跟同游的人 · none 此刻不玩 */
export type Offer = 'folk' | 'peers' | 'none';
export const offerOf = (dark: boolean, others: number): Offer => (!dark ? 'folk' : others > 0 ? 'peers' : 'none');

/** 园里另有几位能一起玩的：同游连着、中转认得玩法，他报过自己在哪（与「邀」同一个口径，只是不论远近） */
export function othersOf(tg: Pick<TgLike, 'canPlay' | 'remotes'> | null): number {
  if (!tg?.canPlay) return 0;
  let n = 0;
  for (const r of tg.remotes.values()) if (r.seen) n++;
  return n;
}

const DARK = new WeakMap<Anlewo, boolean>();
/** 画里天黑了没有（打坐时眼前的天象飞快地转，不算：照坐下以前的） */
export function darkNow(k: Anlewo): boolean {
  const was = DARK.get(k) ?? false;
  if (k.vision) return was;
  const d = darkStep(was, k.atmos.night);
  if (d !== was) DARK.set(k, d);
  return d;
}
/** 此刻跟谁玩 */
export const offerNow = (k: Anlewo): Offer => offerOf(darkNow(k), othersOf(getTogether()));

/**
 * 夜里没有村里人陪：说清楚此刻怎么才玩得成。verb 是「射箭」「蹴鞠」「斗鸡」；near 是近处可以邀的有几位（已经有「邀」的签），
 * names 是园里的人（各带一句在哪）；brief：前面已经说过夜里没有人接着玩，只说怎么再玩
 */
export function nightWords(verb: string, near: number, names: string[], brief = false): string {
  if (near > 0) return brief ? '' : `天黑了，夜里只与同游的人${verb}。`;
  const head = brief ? '' : `天黑了，村里人都歇下了，夜里只与同游的人${verb}。`;
  if (names.length) return `${head}${names.join('、')}，走近些便能相邀；或等天明再来。`;
  return brief ? '且等同游的人来，或天明再来。' : `天黑了，村里人都歇下了。夜里须有同游的人才能${verb}；独自一人，且等天明再来。`;
}
/** 园里的人此刻在哪（近的在前，至多两位）：不远就说不远，远的说在哪一处——不说几步，免得人家走一步面板就变一回 */
function whereabouts(): string[] {
  const tg = getTogether();
  if (!tg?.canPlay) return [];
  return [...tg.remotes.values()].filter((r) => r.seen).sort((a, b) => a.dist - b.dist).slice(0, 2)
    .map((r) => `${tg.label(r.id)}${!r.hidden && r.dist < 60 ? '就在不远处' : farText(99, r.place)}`);
}
/** 照此刻园里的人说（近处的那几位已经有「邀」的签，不另说） */
export const nightLine = (match: Match, verb: string, brief = false) => nightWords(verb, match.near().length, whereabouts(), brief);

/** 「应邀」「谢」与近处可以邀的人各一枚签（正邀着自己的那一位不再出「邀」，免得小屏上多占一行） */
export const companyChoices = (m: Match, verb: string) => [...inboxChoices(m, verb), ...inviteChoices(m, verb).filter((c) => c.id !== `inv:${m.inbox?.fr ?? 0}`)];

/** 面板上跟着人变的那几样（能不能玩、谁可以邀、谁邀着自己；夜里还有园里的人在哪）：变了就重排一回 */
export function companySig(k: Anlewo, m: Match): string {
  const offer = offerNow(k);
  return [offer, m.out?.to ?? 0, ...companyChoices(m, '').map((c) => `${c.id}${c.label}${'off' in c && c.off ? '!' : ''}`), ...(offer === 'folk' ? [] : whereabouts())].join('|');
}
/**
 * 看着面板上那几样：排面板时调一下 mark（记下排的时候是什么样），每帧调 step——半秒多看一回，与排的时候不一样了就返回 true，这时重排。
 * （与「排的时候」比，不与「上一回看」比：刚走到场边那一帧，别人离自己多远还是上一帧算的，排出来的会过时）
 */
export function companyWatch(k: Anlewo, m: Match): { mark(): void; step(dt: number): boolean } {
  let t = 0, sig: string | null = null;
  return {
    mark() { sig = companySig(k, m); },
    step(dt) {
      t -= dt;
      if (t > 0) return false;
      t = 0.6;
      return sig != null && companySig(k, m) !== sig;
    },
  };
}
