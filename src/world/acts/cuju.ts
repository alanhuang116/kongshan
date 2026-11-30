/**
 * 蹴鞠（门前明堂东边的草地上；白打，二人场）：没有球门，两人对踢，鞠不落地。
 *   鞠飞过来，脚下一圈墨晕匀着收、表上的针匀着走，走进「正好」那一段（墨晕转朱）时按「踢」（空格）：人就起脚，鞠落到脚背的那一刻正好碰上。
 *   早了晚了都踢个空，鞠落了地，这一趟就完了。「正好」那一段从头到尾在同一处、一样宽，针也总是一样地走；表一直在，鞠在对面时针在头上等着。
 *   接到的头一脚是颠（鞠起来一人来高，落回自己跟前），第二脚传给对面；时机越准，传得越准、对面越好接。连踢越久，传过来的鞠越低、越快。
 *   脚是真的踢到鞠的（avatar/kick.ts）：鞠落在哪一边就用哪只脚，够不着才挪半步；踢空了也是真的起脚，只是没碰上。不用管脚下。一趟里两人一共踢了几脚，就是这一趟的数（榜 'cuju'：最多几脚）。
 *   一个人来：村里的一位后生陪你踢（谁此刻不在近处就请谁）。
 *   同游时近处有人：「邀某某蹴鞠」，他应了就站到对面；每一脚都把碰上那一刻鞠在哪、多快发过去，两边算出来的弧一样。
 *   按下的那一刻就发（离碰上还有一两百毫秒到四百毫秒，正好抵掉路上的那一点慢），收到的先记着，等鞠在这边也落到他脚背再踢出去；
 *   鞠到了、他那边的还没到，就让鞠在他脚背上轻轻颠着等。他走了、久不应，村里的后生过来接着陪你。
 * 鞠怎么飞在 play/games/ball.ts，鞠在 play/cuju.ts。
 */
import * as THREE from 'three';
import type { Anlewo } from '../Anlewo';
import type { Act } from './types';
import { BACK, LEAD, R as BALL_R, SPAN, TOUCH_Y, WIN, ZONE, bounce, fromInts, hitTime, judge, jugApex, kick, needleAt, passApex, posAt, reachOf, toInts, velAt, type Flight, type V3 } from '../play/games/ball';
import { READY, kickOver, type KickKind } from '../avatar/kick';
import type { Avatar, Side } from '../avatar/types';
import { getTogether } from '../net';
import { Match } from '../play/games/match';
import { companyChoices, companyWatch, nightLine, offerNow } from '../play/games/hours';
import { DEBUG, Partner, afterFrame, cn, hasKb, pickWho, rankText, shunning, type Who } from '../play/games/kit';
import { dice, hash } from '../play/games/dice';
import '../play/games/boards';
import { report } from '../play/board';
import { ballMesh } from '../play/cuju';
import { DOT_INK, DOT_ZHU, Dots } from '../play/pot';
import { V, clamp, onFrame, sfx, stateOf } from '../play/kit';
import { footY } from '../life/spots';
import { groundAt } from '../walk';

/** 场心；两人站处（西、东），相距四米八 */
const FIELD = { x: 12, z: 51 };
const SPOTS = [{ x: FIELD.x - 2.4, z: FIELD.z, yaw: Math.PI / 2 }, { x: FIELD.x + 2.4, z: FIELD.z, yaw: -Math.PI / 2 }];
const PLAYERS: Who[] = [{ id: 'carpenter2', look: 'carpenter2', name: '小乙' }, { id: 'farmson', look: 'farmson', name: '二郎' }, { id: 'miller', look: 'miller', name: '柱子' }, { id: 'kid2', look: 'kid2', name: '虎子' }];
const OP_KICK = 10, OP_DROP = 11, OP_AGAIN = 12;
/** 一脚够得着的地方（按成年人的身量）：比 reachOf 近多少、远多少，偏左偏右多少；踢之前多久起脚（陪踢的人、同游的那一位） */
const NEAR = 0.028, FAR = 0.012, SIDE_IN = 0.04, SIDE_OUT = 0.19, SIDE = 0.1, SWING_AT = 0.2;
/** 发球：鞠搁在脚前多远；在他脚背上颠着等时，颠一下多久 */
const CHIP = 0.52, HOLD = 0.34;

export function create(k: Anlewo): Act | null {
  if (groundAt(FIELD.x, FIELD.z) == null) return null;
  const { state, set, put, flush } = stateOf(k);
  const ball = ballMesh();
  k.world.scene.add(ball);
  const dots = new Dots(40, 2);
  dots.mesh.name = 'games:dots:cuju';
  k.world.scene.add(dots.mesh);
  const g0 = footY(FIELD.x, FIELD.z);
  const restAt = V(FIELD.x + 0.4, g0 + BALL_R, FIELD.z + 0.3);
  ball.position.copy(restAt);

  // —— 一趟 ——
  type Phase = 'intro' | 'play' | 'dropped' | 'off';
  let phase: Phase = 'off', t = 0, me: 0 | 1 = 0, rally = 0, best = 0, seq = 0, kb = false, fb = '', server: 0 | 1 = 0, salt = 1;
  /** 鞠：这一程从哪起飞、飞了多久、谁踢的、飞给谁、他接下来是第几脚（1 颠、2 传）、落到脚背那么高的那一刻 */
  const B = { f: null as Flight | null, t: 0, by: 0 as 0 | 1, to: 0 as 0 | 1, touch: 1 as 1 | 2, hitT: Infinity, landT: Infinity, held: false, heldT: 0, decided: false, /** 在他脚背上颠着等过 */ wait: false, /** 他不踢了：等鞠自己落地 */ fall: false };
  /** 一脚踢出去以后：怎么飞、飞给谁、他接下来是第几脚、这一脚的准头（sq：同游时对面记的序号） */
  interface Go { f: Flight; to: 0 | 1; touch: 1 | 2; q: number; sq?: number }
  /** 已经定了、等碰上那一刻踢出去的：自己按下了的（或陪踢的人定好的）；同游时对面发来的（按先后） */
  let go: Go | null = null;
  const inq: Go[] = [];
  /** 发球：谁、什么时候碰上；什么时候起（都按 clk）；鞠滚到发球的人脚前 */
  let pend: { who: 0 | 1; go: Go; tc: number } | null = null, serveAt = Infinity;
  let roll: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;
  /** 各人的脚：这一脚与接着的一脚（碰上、起脚的那一刻都按 clk 算；hold：在脚背上颠着等时用的时刻） */
  interface Foot { side: Side; kind: KickKind; ball: THREE.Vector3; tc: number; press: number | null; n: number; hold?: number }
  const feet: Array<{ cur: Foot | null; next: Foot | null }> = [{ cur: null, next: null }, { cur: null, next: null }];
  let clk = 0, footN = 0, needle = 0;
  /** 各人接鞠时（会）站在哪；还没挪的那半步（上一脚落定了再挪：脚还在半空就不动身子） */
  const stand: Array<{ x: number; z: number } | null> = [null, null];
  const shift: Array<{ x: number; z: number; d: number; at: number } | null> = [null, null];
  /** 落了地：从哪、以多快落下，过了多久 */
  let drop: { p: V3; v: V3; t: number; g: number } | null = null;
  const at: V3 = [0, 0, 0], vel: V3 = [0, 0, 0];
  let partner: Partner | null = null;
  const leaving: Partner[] = [];
  const keep = shunning(3);
  const match = new Match('cuju', 'cuju', {
    range: 26,
    invited: (fr, label) => { k.note(`${label}邀你蹴鞠。到柴门南边明堂东头的草地，点「蹴鞠」应邀`, 'net'); if (k.act === act) refresh(); },
    start: (_peer, side) => startMatch(side),
    msg: (op, d) => onMsg(op, d),
    end: (why, label) => endMatch(why, label),
  });
  const foe = () => (1 - me) as 0 | 1;
  /** 方才那一位（都走了的时候还要说到他） */
  let lastFoe = '';
  const foeName = () => (match.cur ? match.label(match.peer) : partner?.name ?? lastFoe);
  /** 谁可以邀、天黑没黑变了：开头、落了地的面板跟着换 */
  const watch = companyWatch(k, match);
  const fwd = (i: number) => V(Math.sin(SPOTS[i].yaw), 0, Math.cos(SPOTS[i].yaw));
  /** 某人的左手边 */
  const left = (i: number) => { const f = fwd(i); return V(f.z, 0, -f.x); };
  /** 同游的那一位（没有是 null） */
  const remote = () => (match.cur ? getTogether()?.remotes.get(match.peer) ?? null : null);
  /** 某人的身子、此刻站在哪、身量 */
  const avOf = (i: number): Avatar | null => (i === me ? k.player.av : match.cur ? remote()?.fig ?? null : partner?.fig ?? null);
  const posOf = (i: number): { x: number; z: number } => (i === me ? k.player.pos : match.cur ? remote()?.pos ?? SPOTS[i] : partner?.pos ?? SPOTS[i]);
  const scaleOf = (i: number) => (avOf(i) as unknown as { look?: { scale?: number } } | null)?.look?.scale ?? 1;
  /** 某人站在自己那一处时，接鞠的那一点（脚背高，身前一点；side 偏左 1、偏右 −1） */
  const touchAt = (i: number, side = 0, ox = 0, oz = 0): V3 => { const s = SPOTS[i], f = fwd(i), l = left(i), c = scaleOf(i); const r = reachOf(c); return [s.x + f.x * r + l.x * side * SIDE * c + ox, TOUCH_Y + footY(s.x, s.z), s.z + f.z * r + l.z * side * SIDE * c + oz]; };

  // —— 陪你的人 ——
  const ensurePartner = (walkIn: boolean) => {
    if (partner) return;
    const o = foe(), s = SPOTS[o];
    const who = pickWho(k, PLAYERS, FIELD.x, FIELD.z);
    lastFoe = who.name;
    partner = new Partner(k, who, walkIn ? { x: s.x + 2.5, z: s.z - 4, yaw: Math.PI } : s);
    if (walkIn) partner.walkTo(s.x, s.z, () => partner?.turnTo(s.yaw)); else partner.turnTo(s.yaw);
  };
  const dropPartner = () => {
    const p = partner;
    if (!p) return;
    partner = null;
    p.walkTo(p.pos.x + 3, p.pos.z - 5, () => { p.dispose(); const i = leaving.indexOf(p); if (i >= 0) leaving.splice(i, 1); });
    leaving.push(p);
  };

  // —— 界面 ——
  const method = () => (kb ? '针走进「正好」便按空格' : '针走进「正好」便按「踢」');
  const intro = () => {
    phase = 'intro'; t = 0; watch.mark();
    const others = match.cur ? [] : companyChoices(match, '蹴鞠');
    const waiting = match.out ? `已邀${match.label(match.out.to)}，静候回音。` : '';
    const folk = offerNow(k) === 'folk', name = folk ? partner?.name ?? '村里的后生' : '对面';
    const rule = `白打二人场，不设球门，两人对踢，鞠不落地。鞠到脚边，头一脚颠起，第二脚传给${name}。连踢越多，传得越快。${best ? `这一回最多连踢${cn(best)}脚。` : ''}`;
    set({
      kind: 'cuju', title: '蹴鞠',
      // 天黑了没有村里人陪：只能邀同游的人（没有「开踢」）
      text: folk ? `${rule}${waiting}` : `${rule}\n${waiting || nightLine(match, '蹴鞠')}`,
      choices: [...(folk ? [{ id: 'go', label: '开踢', main: !match.inbox }] : []), ...others, { id: 'done', label: '罢' }],
    });
  };
  /** 天黑了：陪踢的人回家去（正踢着的不管，这一趟完了再说） */
  const sendHome = () => { if (partner && !match.cur && offerNow(k) !== 'folk') { k.note(`天黑了，${partner.name}回家去了`); dropPartner(); } };
  /** 开头、落了地的面板照此刻重排（谁可以邀、谁邀着自己、天黑天亮变了） */
  const refresh = () => {
    if (phase !== 'intro' && phase !== 'dropped') return;
    sendHome();
    if (phase === 'dropped') { droppedView(); return; }
    if (!match.cur && !match.inbox && offerNow(k) === 'folk') ensurePartner(true);
    intro();
  };
  /**
   * 一趟里的界面从头到尾是同一块：表一直在、「正好」那一段一直在同一处，只有针在走、提示换字（板的大小由 styles/extra/cuju.css 定死）。
   */
  const playing = () => {
    const mine = !!B.f && B.to === me && !drop;
    return {
      kind: 'cuju', title: '蹴鞠', count: rally, hint: fb || (mine ? method() : B.f ? `${foeName()}接` : server === me ? '你先起脚' : `${foeName()}先起脚`),
      meter: { v: needle, lo: ZONE[0], hi: ZONE[1], label: '鞠' }, hold: { id: 'kick', label: '踢' }, keys: kb ? [{ key: '空格', label: '踢' }] : undefined, choices: [{ id: 'done', label: '罢' }],
    };
  };
  const view = (now = false) => { if (phase === 'play') put(playing(), now); };
  /** 针：飞给自己的鞠，碰上之前 SPAN 秒走起，匀着走到头就是碰上；别的时候退回头上等着（往前总是匀的，只在碰过以后往回退一次） */
  const stepNeedle = (dt: number) => {
    const want = B.f && B.to === me && !drop ? needleAt(B.hitT - B.t) : 0, was = needle;
    needle = needle > want ? Math.max(want, needle - dt / BACK) : want;
    view(Math.abs(needle - was) > 1e-4);
  };

  // —— 踢 ——
  /**
   * 某人这一脚踢成什么样（只算，还没踢）：q 是准头（0…1）；touch 是他的第几脚（1 颠给自己、2 传给对面）；from 是碰上那一刻鞠在哪。
   * 颠起来的鞠落回他此刻够得着的地方（偏左还是偏右看骰子）；传的落到对面的站处跟前，准头差的落得偏。越踢，传得越低、越快
   */
  const makeGo = (who: 0 | 1, q: number, touch: 1 | 2, from: V3): Go => {
    const r = dice(hash(salt, seq, who, 31)), self = touch === 1;
    const err = (self ? 0.05 : 0.5) * (1 - q), a = r() * Math.PI * 2, e = err * Math.sqrt(r()), side = r() < 0.5 ? 1 : -1, ex = Math.cos(a) * e, ez = Math.sin(a) * e * 0.6;
    const to = self ? who : (1 - who) as 0 | 1;
    const tgt = touchAt(to, side, ex, ez);
    if (self) { const p = stand[who] ?? posOf(who), f = fwd(who), l = left(who), c = scaleOf(who), rr = reachOf(c); tgt[0] = p.x + f.x * rr + l.x * side * SIDE * c + ex; tgt[2] = p.z + f.z * rr + l.z * side * SIDE * c + ez; }
    const apex = g0 + (self ? jugApex(r()) : passApex(rally, r()));
    return { f: kick(from, tgt, apex), to, touch: self ? 2 : 1, q };
  };
  /** 碰上了：鞠从脚上飞出去。这一帧就是碰上的那一刻（脚与鞠对齐） */
  const strike = (who: 0 | 1, g: Go) => {
    const F = feet[who].cur;
    if (F) { F.tc = clk; F.hold = undefined; }
    if (g.sq != null) seq = g.sq - 1;
    launch(g.f, who, g.to, g.touch);
    sfx(k, 'catch', { vel: 0.35 + 0.25 * g.q, pitch: g.to === who ? 1 : 0.85, x: g.f.p[0], z: g.f.p[2] });
  };
  const launch = (f: Flight, by: 0 | 1, to: 0 | 1, touch: 1 | 2) => {
    B.f = f; B.t = 0; B.by = by; B.to = to; B.touch = touch; B.held = B.wait = B.fall = false; B.decided = false;
    B.hitT = hitTime(f, touchAt(to)[1]);
    posAt(f, B.hitT, at);
    B.landT = Math.max(B.hitT, hitTime(f, footY(at[0], at[2]) + BALL_R));
    drop = null; go = null; pend = null; roll = null; rally++; seq++;
    // 对面踢过来了：上一脚自己的那句话收起，提示改说怎么接
    if (by !== me) fb = '';
    receive(to, [at[0], at[1], at[2]], touch);
    // 陪你的人接不接得住、准头多少（照种子）此刻就定下：接得住的到时候踢出去，接不住的起脚踢偏
    if (to !== me && !match.cur && partner) {
      const F = feet[to].next, ok = dice(hash(salt, seq, 77))() < Math.max(0.86, 0.985 - 0.0035 * rally);
      if (ok) go = makeGo(to, 0.45 + 0.55 * dice(hash(salt, seq, 78))(), touch, [at[0], at[1], at[2]]);
      else { B.fall = true; if (F) { shiftOut(to, F); F.tc += 0.05; } }
      if (F) F.press = F.tc - SWING_AT;
    }
    view(true);
  };
  /** 踢偏：脚往外侧让开一截（不从鞠里穿过去） */
  const shiftOut = (i: number, F: Foot) => { const l = left(i), s = (F.side === 'L' ? 1 : -1) * 0.2 * scaleOf(i); F.ball.x += l.x * s; F.ball.z += l.z * s; };
  /**
   * 接鞠：鞠落在身子哪一边就用哪只脚；够不着才挪（朝向不变，只挪到够得着的地方），挪好了站定了再踢。
   * 同游的那一位是他那边自己挪的，这里只定下用哪只脚（到备着的时候照他此刻站的地方再看一回）
   */
  const receive = (i: 0 | 1, c: V3, touch: 1 | 2) => {
    const F = feet[i].cur, busy = F ? F.tc + 0.46 : 0, p = posOf(i), f = fwd(i), l = left(i), sc = scaleOf(i), dx = c[0] - p.x, dz = c[2] - p.z;
    const a = dx * f.x + dz * f.z, b = dx * l.x + dz * l.z, s = b >= 0 ? 1 : -1;
    const rr = reachOf(sc), a1 = clamp(a, rr - NEAR * sc, rr + FAR * sc), b1 = s * clamp(Math.abs(b), SIDE_IN * sc, SIDE_OUT * sc);
    const x = c[0] - f.x * a1 - l.x * b1, z = c[2] - f.z * a1 - l.z * b1, d = Math.hypot(x - p.x, z - p.z);
    // （刚颠起来、差一点点够得着的：身子不动，脚多伸一点就是了）
    if (d > (clk < busy ? 0.045 : 0.012)) { shift[i] = { x, z, d, at: busy }; stand[i] = { x, z }; } else { shift[i] = null; stand[i] = { x: p.x, z: p.z }; }
    const tc = clk + B.hitT;
    feet[i].next = { side: s > 0 ? 'L' : 'R', kind: touch === 1 ? 'up' : 'pass', ball: V(c[0], c[1], c[2]), tc, press: i !== me && match.cur ? tc - SWING_AT : null, n: ++footN };
  };
  /** 各人的脚走一帧：该挪的半步挪过去；到了该备的时候换上下一脚；照时刻交给身子摆 */
  const stepFeet = () => {
    for (const i of [0, 1] as const) {
      const F = feet[i], m = shift[i];
      if (m && clk >= m.at) {
        shift[i] = null;
        if (i === me) { if (m.d <= 0.65) k.player.settleAt(m.x, m.z); else k.player.goTo(m.x, m.z, { r: 0.04 }); }
        else if (partner && !match.cur) { partner.stop(); if (m.d <= 1) partner.step(m.x, m.z, clamp(m.d / 1.3, 0.22, 0.72)); else partner.walkTo(m.x, m.z, undefined, 1.7); }
      }
      if (F.next && (!F.cur || clk >= F.next.tc - READY) && clk >= F.next.tc - READY) {
        F.cur = F.next; F.next = null;
        if (i !== me && match.cur && F.cur.kind !== 'chip') { const p = posOf(i), l = left(i); F.cur.side = (F.cur.ball.x - p.x) * l.x + (F.cur.ball.z - p.z) * l.z >= 0 ? 'L' : 'R'; }
      }
      const c = F.cur, av = avOf(i);
      // 颠着等只在鞠真在他脚背上时才算：不管怎么收的场（走了、落了地、再开一趟），脚都接着放回去，不会僵在半空
      if (c?.hold != null && !(B.f && B.wait && B.to === i)) { c.tc = clk - c.hold; c.hold = undefined; }
      if (c && c.hold == null && kickOver(c.kind, clk - c.tc)) F.cur = null;
      if (!F.cur) { av?.kick?.(null); continue; }
      const u = F.cur;
      av?.kick?.({ side: u.side, kind: u.kind, ball: u.ball, r: BALL_R, t: u.hold ?? clk - u.tc, press: u.press == null ? null : Math.min(-0.02, u.press - u.tc), n: u.n });
    }
  };
  /** 自己踢了个空：真的起脚，照 lead 秒抡出去，落在鞠的外侧 */
  const whiff = (lead: number) => {
    const F = feet[me].cur ?? feet[me].next, c = F?.ball ?? V(...touchAt(me));
    const W: Foot = { side: F?.side ?? 'R', kind: F?.kind === 'pass' ? 'pass' : 'up', ball: c.clone(), tc: clk + lead, press: clk, n: ++footN };
    shiftOut(me, W);
    feet[me].cur = W; feet[me].next = null;
  };
  /** 自己按了「踢」：在「正好」那一段里就起脚（碰上总在鞠落到脚背的那一刻），早了晚了踢个空 */
  const press = () => {
    if (phase !== 'play' || !B.f || B.to !== me || drop || B.decided) return;
    const rest = B.hitT - B.t;
    // 针还没走起来（鞠还高着）：不算
    if (rest > SPAN) return;
    const q = judge(rest);
    B.decided = true;
    if (q < 0) {
      fb = rest > LEAD ? '早了，踢了个空' : '晚了，鞠已落下';
      whiff(rest > LEAD ? 0.19 : 0.14);
      view(true);
      return;
    }
    fb = q > 0.8 ? (B.touch === 1 ? '好！颠起来了' : '好！传过去了') : q > 0.45 ? (B.touch === 1 ? '颠' : '传') : '险，差一点';
    posAt(B.f, B.hitT, at);
    go = makeGo(me, q, B.touch, [at[0], at[1], at[2]]);
    const F = feet[me].cur ?? feet[me].next;
    if (F) F.press = clk;
    // 按下就发：对面收到时，鞠多半也快落到这边的脚背了
    if (match.cur) match.send(OP_KICK, seq + 1, me, B.touch, ...toInts(go.f));
    view(true);
  };
  /** 谁没接住：还在空中的等它自己落到地上；落到地上了（或本来在脚背上颠着）就弹几下滚开，这一趟完了 */
  const miss = (who: 0 | 1) => {
    if (!B.f) return;
    if (!B.wait && B.t < B.landT) { B.fall = true; B.decided = true; go = null; return; }
    if (B.wait) { at[0] = ball.position.x; at[1] = ball.position.y; at[2] = ball.position.z; vel[0] = vel[1] = vel[2] = 0; }
    else { posAt(B.f, B.landT, at); velAt(B.f, B.landT, vel); }
    drop = { p: [at[0], at[1], at[2]], v: [vel[0], vel[1], vel[2]], t: 0, g: footY(at[0], at[2]) };
    B.f = null; go = null; inq.length = 0; shift[0] = shift[1] = null;
    for (const F of feet) F.next = null;
    if (match.cur && who === me) match.send(OP_DROP, seq);
    server = (1 - who) as 0 | 1;
    endRally(who);
  };
  /** 这一趟的结果（已经记过账，面板重排时照着写，不再记一遍） */
  let ended: { n: number; text: string; hint?: string; brief: boolean } | null = null;
  const droppedView = () => {
    if (!ended) return;
    watch.mark();
    const again = !!match.cur || offerNow(k) === 'folk', others = match.cur ? [] : companyChoices(match, '蹴鞠');
    set({
      kind: 'cuju', title: '蹴鞠', count: ended.n, done: ended.n >= 10,
      text: [ended.text, again ? '' : match.out ? `已邀${match.label(match.out.to)}，静候回音。` : nightLine(match, '蹴鞠', ended.brief)].filter(Boolean).join('\n'),
      hint: ended.hint,
      choices: [...others.filter((c) => !c.id.startsWith('inv:')), ...(again ? [{ id: 'again', label: '再踢一趟', main: !match.inbox }] : []), ...others.filter((c) => c.id.startsWith('inv:')), { id: 'done', label: '罢' }],
    });
  };
  /** 夜里对面走了（said 是「某某走了」「某某久不应」），没有人接着踢：鞠就地落下，这一趟到此（踢了几脚照样记） */
  const stopRally = (said: string) => {
    if (B.f) {
      const tt = B.held ? B.hitT : B.t;
      posAt(B.f, tt, at); velAt(B.f, tt, vel);
      drop = { p: [at[0], at[1], at[2]], v: B.held ? [0, 0, 0] : [vel[0], vel[1], vel[2]], t: 0, g: footY(at[0], at[2]) };
      B.f = null; B.held = false;
    }
    fb = ''; server = me;
    endRally(foe(), `${said}。夜里无人接着踢${rally ? '，鞠落了地' : ''}。`);
  };
  /** 一趟完了：记一笔、出结果。lead 是怎么完的（不给就是 who 没接住） */
  const endRally = (who: 0 | 1, lead?: string) => {
    phase = 'dropped'; t = 0;
    const n = rally;
    best = Math.max(best, n);
    const rep = n > 0 ? report(k, 'cuju', n) : null;
    if (n > 0 || !lead) k.log({ kind: 'play', text: `蹴鞠，连踢${cn(n)}脚` });
    const whoName = who === me ? '你' : foeName();
    const count = n > 0 || !lead ? `这一趟两人连踢${cn(n)}脚${n >= 20 && !lead ? '，旁人都喝起彩来' : ''}。` : '';
    ended = { n, brief: !!lead, hint: fb || undefined, text: `${lead ?? `${whoName}没接住，鞠落了地。`}${count}${rep ? `\n${rep.best && rep.prev != null ? '胜过往日。' : ''}${rankText(rep.rank)}。` : ''}` };
    sendHome();
    droppedView();
  };
  /** 开一趟：发球的人把鞠从地上挑起来颠一下 */
  const serve = () => {
    phase = 'play'; t = 0; rally = 0; fb = '';
    drop = null; B.f = null; go = null; pend = null; inq.length = 0; serveAt = Infinity; stand[0] = stand[1] = shift[0] = shift[1] = null;
    for (const F of feet) F.next = null;
    if (server !== me && partner && !match.cur) partner.walkTo(SPOTS[server].x, SPOTS[server].z, () => partner?.turnTo(SPOTS[server].yaw));
    roll = { from: ball.position.clone(), to: chipAt(server), t: 0 };
    set(playing());
    // 同游时由发球的那一边踢出头一脚（对面等他的消息）
    if (match.cur && server !== me) return;
    serveAt = clk + (server === me ? 0.8 : 1.3);
  };
  /** 发球的人把鞠搁在脚前哪里（右脚前） */
  const chipAt = (i: 0 | 1) => {
    const p = i === me ? k.player.pos : SPOTS[i], f = fwd(i), l = left(i), c = scaleOf(i), r = CHIP * c + 0.2 * (1 - c), x = p.x + f.x * r - l.x * SIDE * c, z = p.z + f.z * r - l.z * SIDE * c;
    return V(x, footY(x, z) + BALL_R, z);
  };
  /** 发球：脚尖把地上的鞠挑起来，落回自己跟前 */
  const chip = (who: 0 | 1, g: Go) => {
    const tc = clk + 0.42;
    feet[who].cur = null;
    feet[who].next = { side: 'R', kind: 'chip', ball: V(...g.f.p), tc, press: tc - SWING_AT, n: ++footN };
    pend = { who, go: g, tc };
    roll = { from: ball.position.clone(), to: V(...g.f.p), t: ball.position.distanceTo(V(...g.f.p)) < 0.03 ? 1 : 0.4 };
  };

  // —— 同游 ——
  const startMatch = (side: 0 | 1) => {
    dropPartner();
    me = side; server = 0; salt = match.seed; lastFoe = match.label(match.peer);
    const s = SPOTS[me];
    if (k.act === act) { k.player.settleAt(s.x, s.z); k.player.faceTo = s.yaw; camTo(); }
    k.note(`与${match.label(match.peer)}蹴鞠，${me === 0 ? '你先起脚' : '对面先起脚'}`, 'net');
    serve();
  };
  const onMsg = (op: number, d: number[]) => {
    if (op === OP_KICK) {
      const sq = d[2], who = d[3] as 0 | 1, touch = d[4] as 1 | 2, f = fromInts(d, 5);
      if (who === me) return;
      if (phase !== 'play') { phase = 'play'; rally = 0; set(playing()); }
      // 先记着：等鞠在这边也落到他脚背再踢出去（发的是踢过以后的序号，踢的时候记到同一处）；发球的那一脚先把鞠挑起来
      const g: Go = { f, to: touch === 1 ? who : me, touch: touch === 1 ? 2 : 1, q: 0.8, sq };
      if (!B.f && !pend) { drop = null; chip(who, g); } else inq.push(g);
    } else if (op === OP_DROP) {
      if (B.f && B.to === foe()) miss(foe());
    } else if (op === OP_AGAIN) { salt = match.seed + d[2]; if (phase === 'dropped' || phase === 'intro') serve(); }
  };
  const endMatch = (why: string, label: string) => {
    const words: Record<string, string> = { left: `${label}走了`, quit: `${label}不踢了`, timeout: `${label}久不应`, declined: `${label}谢绝了`, busy: `${label}正忙` };
    k.note(words[why] ?? `${label}走了`, 'net');
    if (k.act !== act) return;
    // 谢绝了、正忙：只是那一封邀请作罢，这边照旧；没在踢的时候走了：面板重排
    if (why === 'declined' || why === 'busy') { refresh(); return; }
    if (phase !== 'play') { if (offerNow(k) === 'folk') ensurePartner(true); refresh(); return; }
    // 夜里没有村里人来接：这一趟到此
    if (offerNow(k) !== 'folk') { stopRally(words[why] ?? `${label}走了`); return; }
    ensurePartner(true);
    if (phase === 'play') {
      k.note(`${partner?.name}过来接着陪你踢`);
      // 鞠正在他那边（等他踢）：算他没接住
      if (B.f && B.to === foe()) { B.held = false; miss(foe()); }
    } else intro();
  };

  // —— 镜头：北边（南边溪岸上一株垂柳，退远了会钻进柳条里），看得见两个人与鞠飞的那一道弧；背后是溪与田。
  // 竖屏（手机竖着拿）横里窄：要把两个人横着都装下就得退到近九米，人只有指头大，看不清是用脚踢的。
  // 所以竖屏站到自己的侧后方三米：自己近而大、抬脚的那一侧对着镜头，对面的人在斜前方，鞠从脚下飞过去、又飞回来
  const camTo = () => {
    if (k.world.camera.aspect >= 1) { k.nav.setPose({ pos: V(FIELD.x - 0.2, g0 + 2.6, FIELD.z - 6.6), look: V(FIELD.x, g0 + 1.1, FIELD.z), fov: 42, yaw: 10, up: 8, down: 6 }, 1.4); return; }
    const s = SPOTS[me], f = fwd(me);
    k.nav.setPose({ pos: V(s.x - f.x * 1.7, g0 + 1.75, s.z - 2.75), look: V(s.x + f.x * 1.6, g0 + 0.55, s.z + 0.1), fov: 52, yaw: 10, up: 8, down: 6 }, 1.4);
  };

  const act: Act & { on(): boolean } = {
    // 天黑了、园里又没有别人：不出（有人邀着自己时照样出，好应邀）
    on: () => k.act === act || !!match.inbox || offerNow(k) !== 'none',
    id: 'cuju', name: '蹴鞠', anchor: V(restAt.x, g0 + 0.7, restAt.z), radius: 3.2, state, noZoom: true,
    get spot() {
      const tg = (window as unknown as { __net?: { remotes: Map<number, { pos: THREE.Vector3; hidden: boolean }> } }).__net;
      let i = 0;
      if (tg) for (const r of tg.remotes.values()) if (!r.hidden && Math.hypot(r.pos.x - SPOTS[0].x, r.pos.z - SPOTS[0].z) < 0.9) i = 1;
      return { ...SPOTS[i] };
    },
    enter() {
      kb = hasKb();
      const p = k.player;
      me = Math.hypot(p.pos.x - SPOTS[1].x, p.pos.z - SPOTS[1].z) < Math.hypot(p.pos.x - SPOTS[0].x, p.pos.z - SPOTS[0].z) ? 1 : 0;
      p.av.setHands('free');
      camTo();
      ended = null;
      if (!match.inbox && offerNow(k) === 'folk') ensurePartner(true);
      intro();
    },
    exit() {
      if (match.cur) match.leave(); else match.cancel();
      const av = k.player.av; av.lookAt(null);
      for (const i of [0, 1]) { avOf(i)?.kick?.(null); feet[i].cur = feet[i].next = null; }
      dropPartner();
      phase = 'off'; B.f = null; drop = null; go = null; pend = null; roll = null; inq.length = 0; serveAt = Infinity; needle = 0;
      ball.position.copy(restAt); ball.rotation.set(0, 0, 0);
      dots.clear(); dots.commit();
      keep.off();
    },
    update(dt) {
      t += dt; flush();
      if ((phase === 'intro' || phase === 'dropped') && watch.step(dt)) refresh();
      const av = k.player.av, s = SPOTS[me];
      keep.set(0, k.player.pos.x, k.player.pos.z, 0.7);
      if (phase === 'play') keep.set(2, FIELD.x, FIELD.z, 1.8);
      // 看着鞠
      av.lookAt(ball.position);
      // 不在接鞠、脚也落定了：慢慢回到自己的站处
      if (phase === 'play' && (!B.f || B.to !== me) && !feet[me].cur && !pend && k.player.settled) {
        // （近的就挪回去，不转身；远的才走）
        const d = Math.hypot(k.player.pos.x - s.x, k.player.pos.z - s.z);
        if (d > 0.65) k.player.goTo(s.x, s.z, { r: 0.1 }); else if (d > 0.15) k.player.settleAt(s.x, s.z);
      }
      if (phase === 'play' && !k.player.walking && k.player.settled) k.player.faceTo = s.yaw;
      stepNeedle(dt);
    },
    input: { tap() { if (phase === 'play') press(); return true; } },
    cmd(c, arg) {
      if (c === 'kick') { if (arg === 'down' || arg == null) press(); }
      else if (c === 'go' && phase === 'intro') {
        if (offerNow(k) !== 'folk') { refresh(); return; }
        match.cancel(); ensurePartner(true); salt = hash(Date.now() & 0xffff, 7); server = me; serve();
      } else if (c === 'again' && phase === 'dropped') {
        if (match.cur) { const add = 1 + (Date.now() % 997); salt = match.seed + add; match.send(OP_AGAIN, add); serve(); }
        else if (offerNow(k) === 'folk') { ensurePartner(true); salt = hash(Date.now() & 0xffff, 8); serve(); }
        else refresh();
      } else if (c === 'accept') match.accept();
      else if (c === 'decline') { match.decline(); refresh(); }
      else if (c.startsWith('inv:')) { const id = Number(c.slice(4)); if (match.invite(id)) { k.note(`已邀${match.label(id)}蹴鞠，静候回音`, 'net'); refresh(); } }
      else if (c === 'done') k.exitAct();
    },
  };

  // —— 每帧：鞠飞、落、颠着等；陪你的人接鞠 ——
  /** 上一帧一起踢的那一位（同游）：不踢了要把他放回平常的摆法 */
  let lastRemote: ReturnType<typeof remote> = null;
  onFrame(k, 'cuju', (dt, time) => {
    const rm = remote();
    if (rm !== lastRemote) { if (lastRemote) { lastRemote.every = false; lastRemote.fig?.kick(null); } lastRemote = rm; }
    if (act !== k.act) { if (lastRemote) { lastRemote.every = false; lastRemote.fig?.kick(null); lastRemote = null; } if (dots.mesh.visible) { dots.clear(); dots.commit(); } for (const p of leaving) p.update(dt, time); return; }
    if (rm) rm.every = true;
    clk += dt;
    // 发球：等站好了就把鞠挑起来；鞠先滚到脚前
    if (clk >= serveAt && phase === 'play' && !B.f && !pend && rally === 0) {
      serveAt = Infinity;
      const p0 = chipAt(server), g = makeGo(server, 0.9, 1, [p0.x, p0.y, p0.z]);
      if (match.cur) match.send(OP_KICK, seq + 1, server, 1, ...toInts(g.f));
      chip(server, g);
    }
    if (roll && !B.f) {
      roll.t = Math.min(1, roll.t + dt / 0.6);
      const e = roll.t * roll.t * (3 - 2 * roll.t), d0 = ball.position.x, d1 = ball.position.z;
      ball.position.lerpVectors(roll.from, roll.to, e);
      ball.rotation.z -= (ball.position.x - d0) / BALL_R; ball.rotation.x += (ball.position.z - d1) / BALL_R;
      if (roll.t >= 1) roll = null;
    }
    if (pend && clk >= pend.tc) { const g = pend; pend = null; strike(g.who, g.go); ball.position.set(...g.go.f.p); }
    else if (B.f) {
      B.t += dt;
      const o = foe();
      if (B.t >= B.hitT && !B.fall && B.to === o && match.cur) {
        // 飞到对面（同游的人）脚背上了：他那边的到了就踢出去；还没到，就在他脚背上轻轻颠着等（颠回脚背的那一刻再踢）
        if (!B.wait) { B.held = B.wait = true; B.heldT = 0; }
        const n0 = Math.floor(B.heldT / HOLD);
        if (B.heldT > 0) B.heldT += dt; else B.heldT = 1e-6;
        const F = feet[o].cur, back = B.heldT <= 1e-6 || Math.floor(B.heldT / HOLD) > n0, u = B.heldT % HOLD;
        posAt(B.f, B.hitT, at);
        // （照序号：早就过了的不要，免得把旧的一脚当成这一脚）
        while (inq.length && inq[0].sq != null && inq[0].sq <= seq) inq.shift();
        if (back && inq.length) { strike(o, inq.shift()!); ball.position.set(...B.f!.p); }
        else {
          ball.position.set(at[0], at[1] + 4.9 * u * (HOLD - u), at[2]);
          if (F) F.hold = 0.055 * Math.sin((Math.PI * 2 * u) / HOLD);
          if (B.heldT > 8) miss(o);
        }
      } else if (B.t >= B.hitT && go && !B.fall) {
        // 碰上了（自己按在「正好」里的，或陪你的人接住的）
        const g = go, who = B.to;
        go = null;
        strike(who, g); ball.position.set(...g.f.p);
      } else {
        posAt(B.f, Math.min(B.t, B.landT), at);
        ball.position.set(at[0], at[1], at[2]);
        // 没有人踢到：鞠落了地
        if (B.t >= B.landT) {
          if (B.to === me) fb = fb && B.decided ? fb : '没踢，鞠落了地'; else fb = `${foeName()}没接住`;
          miss(B.to);
        }
      }
      ball.rotation.x += dt * 9; ball.rotation.z += dt * 4;
    } else if (drop) {
      drop.t += dt;
      // 先落到地上，再弹几下、滚一滚
      const fall = drop.p[1] - (drop.g + BALL_R), vy = drop.v[1];
      const tf = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * 9.8 * Math.max(0, fall)))) / 9.8;
      if (drop.t < tf) { ball.position.set(drop.p[0] + drop.v[0] * drop.t, drop.p[1] + vy * drop.t - 4.9 * drop.t * drop.t, drop.p[2] + drop.v[2] * drop.t); }
      else {
        const p0: V3 = [drop.p[0] + drop.v[0] * tf, drop.g + BALL_R, drop.p[2] + drop.v[2] * tf], v0: V3 = [drop.v[0], vy - 9.8 * tf, drop.v[2]];
        const r = bounce(p0, v0, drop.g, drop.t - tf, at);
        ball.position.set(r.at[0], r.at[1], r.at[2]);
        if (drop.t - tf < 0.02) sfx(k, 'catch', { vel: 0.25, pitch: 0.6, x: p0[0], z: p0[2] });
        if (!r.done) { ball.rotation.x += dt * 5; }
      }
    }
    // 各人的脚（先定好这一帧该摆到哪，身子随后照着摆）
    stepFeet();
    // 陪你的人：看着鞠，不接鞠时回到站处
    if (partner) {
      const o = foe(), s = SPOTS[o];
      partner.fig.lookAt(ball.position);
      if (!partner.walking && (!B.f || B.to !== o) && !feet[o].cur && !pend) {
        const d = Math.hypot(partner.pos.x - s.x, partner.pos.z - s.z);
        if (d > 0.9) partner.walkTo(s.x, s.z, undefined, 0.9); else if (d > 0.15) partner.step(s.x, s.z, clamp(d / 0.9, 0.35, 0.9));
      }
      partner.turnTo(s.yaw);
      partner.update(dt, time);
      keep.set(1, partner.pos.x, partner.pos.z, 0.7);
    }
    for (const p of leaving) p.update(dt, time);
    // 地上：鞠的影子；飞给自己时脚下那一圈墨晕（越近越小，到了那一段转朱）
    dots.clear();
    const gb = footY(ball.position.x, ball.position.z), hgt = ball.position.y - gb;
    dots.add(ball.position.x, gb + 0.02, ball.position.z, 0.1, DOT_INK, 0.42 * clamp(1 - hgt / 4.5));
    if (B.f && B.to === me && !B.held && !B.decided) {
      posAt(B.f, B.hitT, at);
      // （与表上的针一同：碰上之前 SPAN 秒起匀着收，收到头就是碰上；在「正好」里时是朱的）
      const rest = B.hitT - B.t, r = 0.13 + 0.5 * clamp(rest / SPAN), on = Math.abs(rest - LEAD) <= WIN;
      const gy = footY(at[0], at[2]) + 0.025;
      for (let j = 0; j < 18; j++) { const a = (j / 18) * Math.PI * 2 + time * 0.6; dots.add(at[0] + Math.cos(a) * r, gy, at[2] + Math.sin(a) * r, 0.016, on ? DOT_ZHU : DOT_INK, 0.62 * clamp(1.25 - rest / 1.6)); }
    }
    dots.commit();
    DEBUG.cujuFigs = () => [avOf(0), avOf(1)];
    DEBUG.cuju = { phase, me, rally, best, seq, server, to: B.f ? B.to : -1, by: B.by, touch: B.touch, t: B.t, hitT: B.hitT, lead: LEAD, decided: B.decided, needle, held: B.held, drop: !!drop, foot: feet.map((F) => (F.cur ? { side: F.cur.side, kind: F.cur.kind, t: F.cur.hold ?? clk - F.cur.tc, press: F.cur.press != null } : null)), partner: partner?.name ?? null, match: match.cur ? { peer: match.peer, side: match.side } : null };
  });
  afterFrame(k, 'cuju', (dt) => match.tick(dt));
  return act;
}
