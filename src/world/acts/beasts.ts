/**
 * 与鸡犬牛鸭、猫鱼蚁打交道的几件事（生灵本身在 life/fauna/）：
 *   喂鸡 —— 草堂鸡埘边的瓦盆：行囊里有小米、麦粒就抓一把（用去一升），没有就抓一把糠；往地上一撒，鸡咯咯地围过来抢。
 *   捡蛋 —— 清早到上午，母鸡挨个钻进鸡埘下蛋、出来「咯咯哒」；蹲下伸手进草窝，一个一个摸出来（得鸡蛋）。一天两三个。
 *   喂鱼 —— 屋后池的南岸，蹲下往水里撒一点饭粒，鱼聚过来，嘴凑到水面一张一合，水面一圈一圈。
 *   摸狗 —— 甲家的黄狗：蹲下，它过来坐在跟前；按住了摸它的头，它闭着眼往手上拱，摸舒服了往地上一倒、翻出肚皮。
 *   逗猫 —— 松下矮凳上的猫：蹲下，拿一根狗尾草晃；它跳下来伏低了盯着，草一停，屁股一扭扑上去，再拿爪子拍。
 *   赶鸭 —— 黄昏，鸭子在鸭栏西边的岸上：绕到它们身后，慢慢往栏口赶。跑急了它们扑通扑通跳回水里。
 *   观蚁 —— 夏天的午后、闷热起雾的日子：院子里蚂蚁成行地搬家，蹲下来看（《易林》：蚁封穴户，大雨将集）。
 *   添草 —— 牛在棚里的时候（夜里、清早、冬天、雨天）：从棚口的草捆上抱一抱草，添进食槽，牛低头嚼起来。
 *   抱鸡 —— 有一只鸡走散了（托事里会说起）：走近了蹲下抱起来，抱着它送回乙家门前放下。
 * 做完一件，k.log({ kind: 'beast', text }) 记进起居注。
 * 做成了、没有别的可做了（狗挠够了、猫扑够了、鸭子都进了栏……）：让人看一会儿、读完那句话，就自己起身，与点「罢」一样（见 closing）。
 * 喂鱼没有做完的时候，一直喂到自己起身；观蚁末了有一段书要读，也等人自己收。
 */
import * as THREE from 'three';
import type { Anlewo } from '../Anlewo';
import { cylUp, merge, sphere, type Geo } from '../core/geo';
import { PIG, wash } from '../ink/ink';
import { SITE, YARD_Y, ground } from '../site';
import { blocked, groundAt, standable } from '../walk';
import type { Fauna } from '../life/fauna';
import { say } from '../life/fauna/kit';
import { Person } from '../life/person';
import { Parts, creatureMat, paint, tone, trs } from '../life/rig';
import type { Act } from './types';
import { PAIRS, V, openShot, shot } from './lib';
import { hitPlaneY, jpos } from './util';

type St = Record<string, unknown>;
function base(k: Anlewo) {
  const state: St = {};
  const set = (p: St) => { for (const key of Object.keys(state)) delete state[key]; Object.assign(state, p); k.emitAct(); };
  return { state, set };
}
const faunaOf = (k: Anlewo): Fauna | null => (k.life as unknown as { fauna?: Fauna } | null)?.fauna ?? null;
/** 出一声（生灵新要的几声，声音那边没做出来之前借一声） */
const snd = (k: Anlewo, name: string, x: number, z: number, vel = 0.5) => { const s = say(name); if (s) k.sfxAt(s, { x, z, vel }); };
/** 离 (x, z) 最近的能站人的地方 */
function standNear(x: number, z: number, r0 = 0): [number, number] | null {
  for (let r = r0; r <= 3; r += 0.2) for (let a = 0; a < (r ? 16 : 1); a++) { const px = x + Math.cos((a / 16) * Math.PI * 2) * r, pz = z + Math.sin((a / 16) * Math.PI * 2) * r; if (standable(px, pz) != null) return [px, pz]; }
  return null;
}
/**
 * 做这件事时村里人要让开的几个圆（行者蹲着的那一处、那只生灵在的那一处……）：set 放进 Person.shun（每帧挪到它们此刻在的地方），off 拿走。
 * 人走路绕开、要去的地方落在圈里就站在圈外等、站着的被挨上了往外让（见 life/person.ts 的 shun）。
 */
function room(n: number) {
  const ds = Array.from({ length: n }, () => ({ x: 1e6, z: 1e6, r: 0 }));
  let till = 0, lx = 0, lz = 0;
  const set = (i: number, x: number, z: number, r: number) => { const d = ds[i]; d.x = x; d.z = z; d.r = r; till = 0; if (!Person.shun.includes(d)) Person.shun.push(d); };
  const off = () => { till = 0; for (const d of ds) { d.r = 0; const i = Person.shun.indexOf(d); if (i >= 0) Person.shun.splice(i, 1); } };
  return {
    set, off,
    /** 做完了、他起身还站在原处（等着要去那里的人，一散就要往他身上走）：只留他那一个圆，等他走开半步多、或过了八秒再拿走（见 idle） */
    leave(x: number, z: number) { off(); set(0, x, z, CROUCH_R); till = performance.now() + 8000; lx = x; lz = z; },
    /** 每帧（on 里）看一眼：起身后留着的那个圆，人走开了、到时候了就拿走 */
    idle(px: number, pz: number) { if (till && (performance.now() > till || Math.hypot(px - lx, pz - lz) > 0.7)) off(); },
  };
}
/**
 * 做成了：过一会儿自己起身（与点「罢」一样，记的、镜头回去的都一样）。至少 min 秒，话长就多等一会儿，够读完。
 * 每帧 step（起身了返回真，这一帧别再往下做）；人自己先点了「罢」，exit 里 stop 一下就不再管。
 */
function closing(k: Anlewo, id: string) {
  let t = -1;
  return {
    start(text: string, min = 4.5) { t = Math.max(min, 2.4 + text.length * 0.13); },
    stop() { t = -1; },
    step(dt: number) { if (t < 0) return false; t -= dt; if (t > 0) return false; t = -1; if (k.act?.id === id) { letGo(); k.exitAct(); } return true; },
  };
}
/**
 * 自己起身的那一刻手还按着（一直按着「挠」）：右下那方做事的印正好在手指底下露出来，抬手那一下会被当成点了它，接着就做起别的来。
 * 所以按着的手抬起来时那一下不算数；又按了新的一下（或过了几秒）就不再管。
 */
const held = new Set<number>();
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => { held.add(e.pointerId); }, true);
  for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, (e) => { held.delete(e.pointerId); }, true);
}
function letGo() {
  if (!held.size || typeof window === 'undefined') return;
  const eat = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const off = () => { window.removeEventListener('click', eat, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); window.removeEventListener('pointerdown', off, true); };
  const up = () => { window.setTimeout(off, 350); };
  window.addEventListener('click', eat, true);
  window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  window.addEventListener('pointerdown', off, true);
  window.setTimeout(off, 8000);
}
/** 行者蹲着做事时，村里人离他留多远（圆的半径；人自己的身宽另算） */
const CROUCH_R = 0.5;
/** (x, z) 离村里人有多远：此刻站的地方、这件事里去站过和正要去站的几处，取最近的 */
function folkGap(x: number, z: number): number {
  let g = 1e9;
  for (const p of Person.all) {
    if (!p.here) continue;
    g = Math.min(g, Math.hypot(p.pos.x - x, p.pos.z - z));
    for (const s of p.spots) g = Math.min(g, Math.hypot(s.x - x, s.z - z));
  }
  return g;
}
const geo = (g: Geo) => { if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); return g; };
const STRAW = wash({ pig: PIG.mao, dens: 1.35, shade: 1.45, streak: [40, 3, 0.45], grain: 2 });

// —— 存档：自家鸡埘的蛋、做过的事 ——
interface BeastMem { eggs?: { day: number; n: number; laid: number; taken: number } }
const mem = (k: Anlewo): BeastMem => k.mem.get<BeastMem>('beasts', {});

// ———————————————————————— 喂鸡 ————————————————————————
function feedHens(k: Anlewo, F: Fauna): Act | null {
  const H = F.hens, C = H.coop;
  const at = standNear(C.basin.x - 0.95, C.basin.z + 0.1);
  if (!at) return null;
  const { state, set } = base(k);
  let feed: string | null = null, n = 0, t = -1, aim = new THREE.Vector3(), holding = false, holdT = 0;
  const TOTAL = 4, end = closing(k, 'hens');
  const ask = () => set({ title: '喂鸡', hint: '抓一把，往地上撒', text: '瓦盆里有糠。行囊里若有小米、麦粒，也可抓一把。', items: [{ id: 'millet', n: k.bag.count('millet') }, { id: 'wheat', n: k.bag.count('wheat') }], choices: [{ id: 'bran', label: '抓一把糠', main: true }, { id: 'done', label: '罢' }] });
  const ready = () => set({ title: '喂鸡', count: n, total: TOTAL, hint: n === 0 ? '点哪里撒哪里，或按住「撒」' : '再撒一把', hold: { id: 'throw', label: '撒', v: 0 }, choices: [{ id: 'done', label: '罢' }] });
  const throwAt = (x: number, z: number) => {
    if (t >= 0 || n >= TOTAL) return;
    aim.set(x, ground(x, z), z); t = 0;
    k.player.faceTo = Math.atan2(x - k.player.pos.x, z - k.player.pos.z);
  };
  const act: Act = {
    id: 'hens', name: '喂鸡', anchor: V(C.basin.x, C.basin.y + 0.9, C.basin.z), spot: { x: at[0], z: at[1], yaw: -Math.PI / 2 }, radius: 2.2, state, noZoom: true,
    enter() {
      feed = null; n = 0; t = -1; holding = false;
      k.player.av.setHands('free');
      k.nav.setPose(shot(V(at[0] - 1.4, YARD_Y + 0.3, at[1]), 2.4, 4.2, 2.2, 0.1, 44, { yaw: 24, up: 10, down: 10 }), 1.5);
      ask();
    },
    exit() { end.stop(); k.player.av.reach('R', null); k.player.av.reach('L', null); k.player.av.bow = 0; k.player.faceTo = null; if (n > 0) k.log({ kind: 'beast', text: '喂鸡' }); },
    update(dt) {
      if (end.step(dt)) return;
      const av = k.player.av, p = k.player.pos;
      if (holding && feed && t < 0) { holdT += dt; if (holdT > 0.45) { holdT = 0; const a = k.player.yaw + (Math.random() - 0.5) * 0.9, d = 1.4 + Math.random() * 1.2; throwAt(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d); } }
      if (t < 0) return;
      t += dt;
      // 一把：手伸进左手捧着的那一捧里抓，往外一扬，松开
      const chest = jpos(av.joints.chest, _c);
      if (t < 0.45) { av.reach('R', _v.copy(chest).add(_w.set(Math.sin(k.player.yaw) * 0.18, -0.12, Math.cos(k.player.yaw) * 0.18)), { rate: 10 }); av.bow = 0.15; }
      else if (t < 0.85) { av.reach('R', _v.copy(chest).lerp(aim, 0.28).setY(chest.y + 0.05), { rate: 14 }); av.bow = 0.05; if (t - dt < 0.6) { H.scatter(aim.x, aim.z, feed === 'bran' ? 10 : 14); snd(k, 'grain', aim.x, aim.z, 0.5); } }
      else { av.reach('R', null); av.bow = 0; t = -1; n++;
        if (n >= TOTAL) {
          const text = feed === 'bran' ? '三只母鸡低头争啄，嘴边沾满糠末。' : feed === 'wheat' ? '麦粒撒了一地，鸡咯咯争食，互不相让。' : '小米撒得满地金黄，鸡抢作一团。';
          set({ title: '喂鸡', count: n, total: TOTAL, text, choices: [{ id: 'done', label: feed === 'bran' ? '拍拍手上的糠' : '拍拍手' }], done: true });
          end.start(text, 6);
        }
        else ready();
      }
      av.reach('L', _v.copy(chest).add(_w.set(Math.sin(k.player.yaw) * 0.22 - Math.cos(k.player.yaw) * 0.05, -0.18, Math.cos(k.player.yaw) * 0.22 + Math.sin(k.player.yaw) * 0.05)), { rate: 8 });
    },
    input: {
      tap(pt) {
        if (!feed) return true;
        const hit = hitPlaneY(k.world.ray(pt.nx, pt.ny).ray, k.player.pos.y + 0.02, _h);
        if (hit && Math.hypot(hit.x - k.player.pos.x, hit.z - k.player.pos.z) < 5) throwAt(hit.x, hit.z);
        return true;
      },
    },
    cmd(c, arg) {
      if (c === 'done') { k.exitAct(); return; }
      if (!feed && c === 'item' && (arg === 'millet' || arg === 'wheat')) { if (k.bag.take(arg, 1, { verb: '用去' })) { feed = arg; ready(); } return; }
      if (!feed && c === 'bran') { feed = 'bran'; snd(k, 'grain', C.basin.x, C.basin.z, 0.3); ready(); return; }
      if (feed && c === 'throw') { holding = arg === 'down'; if (holding) { holdT = 1; } }
    },
  };
  return act;
}

// ———————————————————————— 捡蛋 ————————————————————————
function eggs(k: Anlewo, F: Fauna): Act | null {
  const H = F.hens, C = H.coop, fx = Math.sin(C.yaw), fz = Math.cos(C.yaw);
  const at = standNear(C.door.x + fx * 0.25, C.door.z + fz * 0.25);
  if (!at) return null;
  const { state, set } = base(k);
  let reach = -1, rt = 0, got = 0;
  const end = closing(k, 'eggs');
  const tags = () => { const out: St[] = []; for (let i = 0; i < Math.min(3, H.eggs); i++) { const p = H.eggPos(i, _v); out.push({ id: 'e' + i, text: '蛋', x: p.x, y: p.y + 0.06, z: p.z, kind: 'hot' }); } return out; };
  const show = () => H.eggs > 0 ? set({ title: '捡蛋', count: got, hint: '点一枚蛋，伸手去摸', tags: tags(), choices: [{ id: 'done', label: '罢' }] })
    : set({ title: '捡蛋', count: got, text: got ? `摸出${got === 1 ? '一' : got === 2 ? '两' : '三'}个，尚带余温。` : '窝里空着，只剩几根草。', choices: [{ id: 'done', label: '起身' }], done: got > 0 });
  return {
    id: 'eggs', name: '捡蛋', anchor: V(C.nest.x, C.nest.y + 0.55, C.nest.z), spot: { x: at[0], z: at[1], yaw: C.yaw + Math.PI }, radius: 2.0, state, noZoom: true,
    on: () => H.eggs > 0,
    enter() {
      got = 0; reach = -1;
      const av = k.player.av; av.setPose('crouch', 1.0); av.setHands('free'); av.lookAt(C.nest);
      k.nav.setPose({ pos: V(at[0] + fx * 1.25 - fz * 0.5, C.nest.y + 0.95, at[1] + fz * 1.25 + fx * 0.5), look: V(C.nest.x, C.nest.y + 0.05, C.nest.z), fov: 40, yaw: 16, up: 8, down: 8 }, 1.4);
      show();
    },
    exit() { end.stop(); const av = k.player.av; av.reach('R', null); av.lookAt(null); if (got) k.log({ kind: 'beast', text: `捡蛋 ${got} 个` }); },
    update(dt) {
      if (end.step(dt)) return;
      if (reach < 0) return;
      rt += dt;
      const av = k.player.av, p = H.eggPos(reach, _v);
      av.reach('R', rt < 0.9 ? p.clone().add(_w.set(0, 0.02, 0)) : jpos(av.joints.chest, _c).add(_w.set(0, -0.15, 0)), { rate: 7 });
      if (rt > 0.9 && rt - dt <= 0.9) { H.takeEgg(); got++; k.bag.add('egg', 1); k.sfxAt('swish', { x: p.x, z: p.z, vel: 0.2 }); saveEggs(k, F); }
      if (rt > 1.5) { reach = -1; av.reach('R', null); show(); if (H.eggs <= 0) end.start(String(state.text ?? '')); }
    },
    cmd(c, arg) {
      if (c === 'done') { k.exitAct(); return; }
      if (c === 'tag' && reach < 0 && typeof arg === 'string' && H.eggs > 0) { reach = Math.min(H.eggs - 1, Number(arg.slice(1)) || 0); rt = 0; k.sfxAt('swish', { x: C.nest.x, z: C.nest.z, vel: 0.15 }); set({ title: '捡蛋', count: got, hint: '' }); }
    },
  } as Act & { on(): boolean };
}
function saveEggs(k: Anlewo, F: Fauna) { const L = F.hens.lay; k.mem.patch('beasts', { eggs: { day: L.day, n: L.n, laid: L.laid, taken: L.taken } }); }

// ———————————————————————— 喂鱼 ————————————————————————
function feedFish(k: Anlewo, F: Fauna): Act | null {
  const P = SITE.pond;
  const at = standNear(P.x - 1.4, P.z + P.rz + 0.85);
  if (!at) return null;
  const { state, set } = base(k);
  let n = 0, t = -1;
  const aim = new THREE.Vector3();
  const hint = () => set({ title: '喂鱼', count: n, hint: n ? '鱼聚拢来，嘴一张一合' : '点水面，撒些饭粒', choices: [{ id: 'toss', label: '撒一点', main: true }, { id: 'done', label: '罢' }] });
  const toss = (x: number, z: number) => { if (t >= 0) return; aim.set(x, P.y, z); t = 0; };
  return {
    id: 'fishFeed', name: '喂鱼', anchor: V(at[0], P.y + 0.9, at[1] - 0.8), spot: { x: at[0], z: at[1], yaw: Math.PI }, radius: 2.2, state, noZoom: true,
    on: () => k.atmos.night < 0.6 && k.atmos.w.snow < 0.5,
    enter() {
      n = 0; t = -1;
      const av = k.player.av; av.setPose('crouch', 1.0); av.setHands('free');
      k.nav.setPose({ pos: V(at[0] + 1.6, P.y + 2.2, at[1] + 1.8), look: V(at[0] - 0.4, P.y, at[1] - 2.2), fov: 44, yaw: 22, up: 10, down: 10 }, 1.5);
      hint();
    },
    exit() { k.player.av.reach('R', null); if (n) k.log({ kind: 'beast', text: '喂鱼' }); },
    update(dt) {
      if (t < 0) return;
      t += dt;
      const av = k.player.av;
      av.reach('R', jpos(av.joints.chest, _c).lerp(aim, t < 0.4 ? 0.15 : 0.3).setY(P.y + 0.45), { rate: 10 });
      if (t > 0.45 && t - dt <= 0.45) { F.fish.feed(aim.x, aim.z); k.land.ripple(aim.x, aim.z, 0.6); k.sfxAt('ripple', { x: aim.x, z: aim.z, vel: 0.3 }); }
      if (t > 0.8) { t = -1; av.reach('R', null); n++; hint(); }
    },
    input: {
      tap(pt) {
        const hit = hitPlaneY(k.world.ray(pt.nx, pt.ny).ray, P.y, _h);
        if (hit && Math.hypot((hit.x - P.x) / P.rx, (hit.z - P.z) / P.rz) < 0.85 && Math.hypot(hit.x - at[0], hit.z - at[1]) < 6) toss(hit.x, hit.z);
        return true;
      },
    },
    cmd(c) { if (c === 'done') k.exitAct(); else if (c === 'toss') toss(at[0] - 0.3 + (Math.random() - 0.5), at[1] - 1.9 - Math.random()); },
  } as Act & { on(): boolean };
}

// ———————————————————————— 摸狗 ————————————————————————
/** 绕着一点换一边找地方时依次试的偏角（先正对着，再左右斜着、两侧，末了身后） */
const SIDES = [0, -0.5, 0.5, -1.0, 1.0, -1.5, 1.5, -2.1, 2.1, Math.PI];
/** 狗坐在行者跟前多远（dog.ts 的 Pet）；村里人离狗留多远（圆的半径：狗身子连头带尾一米来长，翻肚皮时横过来） */
const DOG_AT = 0.72, DOG_R = 0.62;
function petDog(k: Anlewo, F: Fauna): Act {
  const D = F.dog;
  const { state, set } = base(k);
  const spot = { x: D.pos.x, z: D.pos.z + 1, yaw: Math.PI }, anchor = new THREE.Vector3(), seat = { x: 0, z: 0 }, keep = room(3);
  let happy = 0, holding = false, belly = false, scratched = 0, turn = 0, over = -1, idle = 0;
  const end = closing(k, 'dog');
  /** 挠够了（或翻着肚皮等了半天没人挠）：让人看它躺一会儿，它一翻身起来，人也就起身 */
  const enough = (text: string) => {
    over = 0; holding = false;
    k.player.av.reach('R', null);
    set({ title: '摸狗', text, meter: { v: happy, label: '欢喜' }, choices: [{ id: 'done', label: '起身' }], done: true });
    end.start(text, 6);
  };
  const show = () => set({ title: '摸狗', hint: belly ? '它躺倒了，翻出肚皮' : holding ? '它眯着眼，往你手上拱' : '按住「摸」，摸它的头', meter: { v: happy, label: '欢喜' }, hold: { id: 'pat', label: belly ? '挠' : '摸', v: happy }, choices: [{ id: 'done', label: '罢' }] });
  /** 行者蹲在狗的 a 那一边一米处行不行：站得住，村里人不在那里、也不要去那里站 */
  const room1 = (a: number) => { const x = D.pos.x + Math.sin(a), z = D.pos.z + Math.cos(a); return folkGap(x, z) > CROUCH_R + 0.4 && standable(x, z) != null; };
  /** 狗从此刻在的地方直着走得到 (x, z)（dog.ts 的 goTo 是直着走的，碰上东西就停），也不从蹲着的人 p 身上穿过去 */
  const dogLine = (x: number, z: number, p: THREE.Vector3) => {
    const dx = x - D.pos.x, dz = z - D.pos.z, d = Math.hypot(dx, dz);
    if (d > 8) return true;
    for (let s = 0.3; s < d; s += 0.2) if (blocked(D.pos.x + (dx * s) / d, D.pos.z + (dz * s) / d, 'ground', 0.18)) return false;
    const t = d > 1e-3 ? Math.max(0, Math.min(1, ((p.x - D.pos.x) * dx + (p.z - D.pos.z) * dz) / (d * d))) : 0;
    return Math.hypot(D.pos.x + dx * t - p.x, D.pos.z + dz * t - p.z) > 0.42;
  };
  /**
   * 狗在他哪一边坐下（他面朝的方向）：照 y0 那一边先试；那里有村里人站着、有人要去站，挨着墙、篱笆（坐着时身后一拃、翻肚皮时身子横过来，头尾都别碰着），
   * 或狗走不过去，就左右斜着、再两侧……挑头一处都不碍的；都碍着就挑离村里人最远的那一边
   */
  const sideFor = (p: THREE.Vector3, y0: number) => {
    let best = y0, bestG = -1;
    for (const s of SIDES) {
      const y = y0 + s, fx = Math.sin(y), fz = Math.cos(y), sx = p.x + fx * DOG_AT, sz = p.z + fz * DOG_AT, b = y + Math.PI + 1.3, bx = Math.sin(b), bz = Math.cos(b);
      if (standable(sx, sz, 'ground', 0.28) == null || blocked(sx + fx * 0.3, sz + fz * 0.3, 'ground', 0.12) || blocked(sx + bx * 0.42, sz + bz * 0.42, 'ground', 0.1) || blocked(sx - bx * 0.36, sz - bz * 0.36, 'ground', 0.1) || !dogLine(sx, sz, p)) continue;
      const g = folkGap(sx, sz);
      if (g > DOG_R + 0.4) return y;
      if (g > bestG) { bestG = g; best = y; }
    }
    return best;
  };
  /** 村里人让开：行者蹲着的一处、狗要去卧的一处、狗此刻在的一处 */
  const clearRoom = () => { const p = k.player.pos; keep.set(0, p.x, p.z, CROUCH_R); keep.set(1, seat.x, seat.z, DOG_R); keep.set(2, D.pos.x, D.pos.z, DOG_R); };
  return {
    id: 'dog', name: '摸狗', anchor, spot, radius: 2.4, state, noZoom: true,
    on() {
      const p = k.player.pos;
      keep.idle(p.x, p.z);
      // 跟着狗：站在它朝人的那一侧一米远。那里站着村里人、有人要去站（扫地、喂鸡的那几处），或站不住，就绕着狗换一边
      // （走近了以后先试上回换到的那一边，免得人一挪它就来回跳）。正摸着的时候不动：就是他蹲着的那一处（起身就在原处站起来）
      if (k.act?.id !== 'dog') {
        const dx = p.x - D.pos.x, dz = p.z - D.pos.z, d = Math.hypot(dx, dz), a0 = d > 1e-3 ? Math.atan2(dx, dz) : 0;
        if (d < 24) {
          if (d > 6) turn = 0;
          if (!room1(a0 + turn)) { turn = 0; for (const s of SIDES) if (room1(a0 + s)) { turn = s; break; } }
        } else turn = 0;
        const a = a0 + turn;
        spot.x = D.pos.x + Math.sin(a); spot.z = D.pos.z + Math.cos(a); spot.yaw = a + Math.PI;
      }
      anchor.set(D.pos.x, D.pos.y + 0.9, D.pos.z);
      return D.awake && k.atmos.night < 0.6 && k.atmos.w.rain < 0.5;
    },
    enter() {
      happy = 0; holding = false; belly = false; scratched = 0; over = -1; idle = 0;
      // 远远点了它走过来的，常是狗迎上来又跟在身后，人到了还得掉过身来——没转完就开始了（Anlewo 等转身最多一两秒），
      // 所以按他转完以后面朝的那一边算（faceTo）：狗绕到那一边坐下，镜头也按那一边摆
      const av = k.player.av, p = k.player.pos, y0 = k.player.faceTo ?? k.player.yaw;
      av.setPose('crouch', 1.0); av.setHands('free');
      // 狗过来坐在他跟前 0.72 米（dog.ts 的 Pet）；跟前那一处碍着就换一边，他转过身对着它
      const y = sideFor(p, y0);
      if (Math.abs(Math.atan2(Math.sin(y - y0), Math.cos(y - y0))) > 0.02) k.player.faceTo = y;
      seat.x = p.x + Math.sin(y) * DOG_AT; seat.z = p.z + Math.cos(y) * DOG_AT;
      spot.x = p.x; spot.z = p.z; spot.yaw = y;
      D.pet('come', { x: p.x, z: p.z, yaw: y });
      clearRoom();
      // 机位：从侧面看人与狗（两个都是侧影，摸它的右手在近处），看的是两个当中、齐手高的那一点。
      // 先试右手那一侧（略偏后一点，狗的脸转过来一些），挡着就试左边，再试前面斜着；人的正背后不去——从那里看，狗全被他的身子挡住了。
      // 狗常卧在甲家矮墙根：哪一面有墙、篱笆、过路的人挡着，就换一面（openShot）。拖动时绕着转，也只转到背后斜四十五度为止。
      const c = V(p.x + Math.sin(y) * 0.36, p.y + 0.42, p.z + Math.cos(y) * 0.36), deg = Math.PI / 180;
      const side = [-100, -88, -112, -76, 100, 88, 112, 76, -55, 55, -35, 35, -15, 15];
      const s = openShot(c, side.map((a) => y + a * deg), k.world.camera.aspect < 1 ? 3.0 : 2.6, 0.85, 0, 42, { up: 28, down: 8 });
      const th = Math.atan2(Math.sin(s.dirYaw - y), Math.cos(s.dirYaw - y)) / deg;
      k.nav.setPose({ ...s, orbit: [-135 - th, 135 - th] }, 1.4);
      snd(k, 'dogWhine', D.pos.x, D.pos.z, 0.4);
      show();
    },
    exit() { end.stop(); D.pet(null); keep.leave(spot.x, spot.z); const av = k.player.av; av.reach('R', null); av.reach('L', null); av.bow = 0; if (happy > 0.3) k.log({ kind: 'beast', text: belly ? '摸狗，它翻了肚皮' : '摸狗' }); },
    update(dt) {
      if (end.step(dt)) return;
      const av = k.player.av, p = D.pos;
      clearRoom();
      if (over >= 0) {
        // 收着：先看它四脚朝天躺一会儿，再翻身坐起来
        over += dt;
        if (over > 3 && over - dt <= 3) D.pet('come');
        av.bow = Math.max(0, av.bow - dt);
        return;
      }
      // 翻着肚皮没人挠：等一阵，它自己起来
      if (belly && !holding) { idle += dt; if (idle > 14) { enough('它翻着肚皮等了半晌，不见人挠，翻身起来，抖了抖毛。'); return; } } else idle = 0;
      if (holding) {
        happy = Math.min(1, happy + dt * (belly ? 0.12 : 0.16));
        // 手：在头上、背上一下一下地捋；翻了肚皮就挠肚皮
        const fx = Math.sin(D.q.yaw), fz = Math.cos(D.q.yaw), s = Math.sin(performance.now() * 0.006);
        const target = belly ? _v.set(p.x + fz * 0.05, p.y + 0.3, p.z - fx * 0.05) : _v.set(p.x + fx * (0.18 + 0.08 * s), p.y + 0.62, p.z + fz * (0.18 + 0.08 * s));
        av.reach('R', target, { rate: 9 }); av.bow = 0.25;
        if (!belly && happy > 0.6) { D.pet('lean'); }
        if (!belly && happy >= 0.98) { belly = true; happy = 0.5; D.pet('belly'); snd(k, 'dogWhine', p.x, p.z, 0.5); show(); }
        if (belly) { scratched += dt; if (scratched > 4) { happy = 1; enough('它四脚朝天，尾巴扫得尘土乱飞。挠够了，翻身起来，抖了抖毛。'); return; } }
        if (Math.floor(happy * 10) !== Math.floor((happy - dt * 0.16) * 10)) k.emitAct();
        (state.meter as { v: number }).v = happy; if (state.hold) (state.hold as { v: number }).v = happy;
      } else { av.reach('R', null); av.bow = Math.max(0, av.bow - dt); }
    },
    cmd(c, arg) {
      if (c === 'done') { k.exitAct(); return; }
      // （收着的时候不认了：「挠」那枚键收起来时界面会补发一声松开，先前这一声把收尾的那一屏又盖了回去，就一直收不了）
      if (c === 'pat' && over < 0) { holding = arg === 'down'; if (holding && !belly) D.pet('lean'); else if (!belly && !holding) D.pet('come'); show(); }
    },
  } as Act & { on(): boolean };
}

// ———————————————————————— 逗猫 ————————————————————————
function teaseCat(k: Anlewo, F: Fauna): Act | null {
  const Cc = F.cat, B = { x: (SITE.pines[0].x + SITE.pines[1].x) / 2 + 0.05, z: (SITE.pines[0].z + SITE.pines[1].z) / 2 };
  const at = standNear(B.x - 1.55, B.z);
  if (!at) return null;
  const { state, set } = base(k);
  // 狗尾草：一根细茎，梢上一穗毛
  const grass = new THREE.Mesh(merge([geo(cylUp(0.0025, 0.0035, 0.34, 4)), geo(sphere(1, 6, 5).scale(0.012, 0.04, 0.012).translate(0.004, 0.36, 0))]), wash({ pig: [0.86, 0.86, 0.7], dens: 1.2, shade: 1.3 }));
  grass.visible = false; k.world.scene.add(grass);
  const tip = new THREE.Vector3();
  let waving = false, t = 0, n0 = 0, still = 0;
  const end = closing(k, 'cat');
  const show = () => set({ title: '逗猫', count: Cc.pounced - n0, hint: waving ? '草一停，它便扑' : '按住「晃」，晃动狗尾草', hold: { id: 'wave', label: '晃', v: Math.min(1, (Cc.pounced - n0) / 3) }, choices: [{ id: 'done', label: '罢' }] });
  return {
    id: 'cat', name: '逗猫', anchor: V(B.x, YARD_Y + 0.9, B.z), spot: { x: at[0], z: at[1], yaw: Math.PI / 2 }, radius: 2.2, state, noZoom: true,
    on: () => Cc.onBench,
    enter() {
      waving = false; t = 0; still = 0; n0 = Cc.pounced;
      const av = k.player.av; av.setPose('crouch', 1.0); av.setHands('free');
      grass.visible = true; av.joints.handR.add(grass); grass.position.set(0, 0.02, 0); grass.rotation.set(-0.9, 0, 0);
      k.nav.setPose({ pos: V(at[0] - 0.4, YARD_Y + 1.15, at[1] + 2.2), look: V(at[0] + 0.9, YARD_Y + 0.15, at[1]), fov: 44, yaw: 22, up: 8, down: 8 }, 1.4);
      show();
    },
    exit() { end.stop(); Cc.lure(null); grass.removeFromParent(); grass.visible = false; k.world.scene.add(grass); k.player.av.reach('R', null); if (Cc.pounced > n0) k.log({ kind: 'beast', text: '逗猫' }); },
    update(dt) {
      if (end.step(dt)) return;
      t += dt;
      const av = k.player.av, p = k.player.pos, y = k.player.yaw, fx = Math.sin(y), fz = Math.cos(y), rx = -Math.cos(y), rz = Math.sin(y);
      // 手：晃的时候草梢在身前地上左右跳；不晃就停在那里
      const sway = waving ? Math.sin(t * 5.2) * 0.32 + Math.sin(t * 11.3) * 0.08 : 0, hop = waving ? Math.abs(Math.sin(t * 7)) * 0.12 : 0;
      if (!waving) still += dt; else still = 0;
      av.reach('R', _v.set(p.x + fx * 0.42 + rx * (0.12 + sway * 0.5), p.y + 0.42 + hop * 0.6, p.z + fz * 0.42 + rz * (0.12 + sway * 0.5)), { rate: 12, dir: _w.set(fx, -0.55, fz).normalize() });
      grass.updateWorldMatrix(true, false); tip.set(0, 0.36, 0).applyMatrix4(grass.matrixWorld);
      Cc.lure(tip, waving);
      if (Cc.pounced - n0 >= 3 && state.done !== true) { const text = '扑过三回，猫忽然没了兴致，坐下舔起爪子，只当没这回事。'; waving = false; set({ title: '逗猫', count: 3, text, choices: [{ id: 'done', label: '起身' }], done: true }); end.start(text, 6); }
      else if (state.done !== true && Math.floor(t * 2) !== Math.floor((t - dt) * 2)) show();
    },
    cmd(c, arg) {
      if (c === 'done') { k.exitAct(); return; }
      if (c === 'wave' && state.done !== true) { waving = arg === 'down'; show(); }
    },
  } as Act & { on(): boolean };
}

// ———————————————————————— 赶鸭 ————————————————————————
function herdDucks(k: Anlewo, F: Fauna): Act | null {
  const Dk = F.ducks, at = standNear(Dk.bank.x0 - 1.2, (Dk.bank.z0 + Dk.bank.z1) / 2);
  if (!at) return null;
  const { state, set } = base(k);
  let doneOnce = false;
  const end = closing(k, 'ducks');
  const show = () => {
    const n = Dk.inPen, T = Dk.total;
    if (n >= T) { if (!doneOnce) { doneOnce = true; k.log({ kind: 'beast', text: '赶鸭进栏' }); end.start('', 7); } set({ title: '赶鸭', count: n, total: T, text: '五只都进了栏，挤作一处，嘎嘎两声便不响了。日之夕矣。', choices: [{ id: 'done', label: '罢' }], done: true }); return; }
    set({ title: '赶鸭', count: n, total: T, hint: '绕到鸭后，缓步赶向栏口；一跑，便跳回水里', choices: [{ id: 'done', label: '罢' }] });
  };
  return {
    id: 'ducks', name: '赶鸭', anchor: V(at[0] + 2.5, ground(at[0], at[1]) + 1.0, at[1]), spot: { x: at[0], z: at[1], yaw: Math.PI / 2 }, radius: 3.5, state, free: true,
    on: () => Dk.onBank > 0 && Dk.inPen < Dk.total,
    enter() { doneOnce = false; Dk.herd(true); k.player.av.setHands('sleeve'); show(); },
    exit() { end.stop(); Dk.herd(false); },
    update(dt) { if (end.step(dt)) return; const n = Dk.inPen; if (n !== state.count) show(); },
    cmd(c) { if (c === 'done') k.exitAct(); },
  } as Act & { on(): boolean };
}

// ———————————————————————— 观蚁 ————————————————————————
function ants(k: Anlewo): Act | null {
  const at = standNear(-7.6, 14.4);
  if (!at) return null;
  const { state, set } = base(k);
  // 一行蚂蚁：从旧穴（A）到新穴（B），一路弯弯的；有的叼着白白的蚁卵
  const gy = groundAt(at[0], at[1]) ?? YARD_Y;
  const A = new THREE.Vector3(at[0] + 0.35, gy, at[1] - 0.95), Bp = new THREE.Vector3(at[0] + 1.45, gy, at[1] - 0.25);
  const P = new Parts(creatureMat({ body: 0.1, shade: 1.3, line: 0.4 }), 'ants'), dark = tone(PIG.jiao, 2.4);
  const ant = merge([paint(sphere(1, 5, 4).scale(0.0018, 0.0016, 0.0022), dark).translate(0, 0.0018, 0.0034), paint(sphere(1, 5, 4).scale(0.0015, 0.0014, 0.0018), dark).translate(0, 0.0018, 0.0006), paint(sphere(1, 5, 4).scale(0.0024, 0.002, 0.0032), dark).translate(0, 0.002, -0.0035)]);
  const egg = paint(sphere(1, 5, 4).scale(0.0016, 0.0013, 0.0024), [0.97, 0.96, 0.92]);
  const N = 34, ks: number[] = [], eggsK: number[] = [];
  for (let i = 0; i < N; i++) { ks.push(P.add(ant)); eggsK.push(P.add(egg)); }
  const mound = paint(sphere(1, 8, 4).scale(0.05, 0.012, 0.045), tone(PIG.tu, 1.6));
  const mk = [P.add(mound), P.add(mound)];
  P.build(); P.mesh.visible = false; k.world.scene.add(P.mesh);
  for (let i = 0; i < N; i++) { P.hide(ks[i]); P.hide(eggsK[i]); }
  const path = (u: number, lane: number, out: THREE.Vector3) => { const w = Math.sin(u * Math.PI) * 0.12 + Math.sin(u * 9 + lane) * 0.012; out.lerpVectors(A, Bp, u); out.x += -0.3 * w; out.z += 0.4 * w; out.y = (groundAt(out.x, out.z) ?? gy) + 0.0005; return out; };
  let t = 0, done = false;
  const yi = '「蚁封穴户，大雨将集。」';
  return {
    id: 'ants', name: '观蚁', anchor: V(at[0] + 0.8, gy + 0.6, at[1] - 0.6), spot: { x: at[0], z: at[1], yaw: Math.atan2(Bp.x - at[0], Bp.z - at[1]) - 0.6 }, radius: 2.0, state, noZoom: true,
    on: () => (k.season === 'summer' || (k.season === 'spring' && k.atmos.w.mist > 0.2) || (k.season !== 'winter' && k.atmos.w.mist > 0.3)) && k.atmos.night < 0.3 && k.atmos.w.rain < 0.2 && (k.atmos.hour > 12.5 || k.atmos.w.mist > 0.2),
    enter() {
      t = 0; done = false;
      const av = k.player.av; av.setPose('crouch', 1.0); av.setHands('lap'); av.bow = 0.55;
      P.mesh.visible = true;
      P.place(mk[0], trs(_m, A.x, A.y, A.z)); P.place(mk[1], trs(_m, Bp.x, Bp.y, Bp.z, 0.7));
      const mid = new THREE.Vector3().lerpVectors(A, Bp, 0.5);
      k.nav.setPose({ pos: V(mid.x - 0.25, gy + 0.38, mid.z + 0.55), look: V(mid.x + 0.05, gy, mid.z - 0.05), fov: 36, yaw: 18, up: 8, down: 6 }, 1.6);
      k.world.fpsCap = 30;
      set({ title: '观蚁', hint: '蚂蚁成行，正搬家', progress: 0, quiet: true });
    },
    exit() { P.mesh.visible = false; k.player.av.bow = 0; k.world.fpsCap = 0; },
    update(dt) {
      t += dt;
      for (let i = 0; i < N; i++) {
        // 一来一去两股：去的叼着卵，回的空着
        const back = i % 3 === 2, sp = 0.055 + 0.01 * ((i * 7) % 5) / 5, u0 = ((t * sp + i / N) % 1 + 1) % 1, u = back ? 1 - u0 : u0;
        path(u, back ? 1.3 : 0, _v); path(Math.min(1, Math.max(0, u + (back ? -0.01 : 0.01))), back ? 1.3 : 0, _w);
        const yaw = Math.atan2(_w.x - _v.x, _w.z - _v.z) + 0.25 * Math.sin(t * 12 + i);
        P.place(ks[i], trs(_m, _v.x, _v.y, _v.z, yaw));
        if (!back) P.place(eggsK[i], trs(_m, _v.x + Math.sin(yaw) * 0.006, _v.y + 0.003, _v.z + Math.cos(yaw) * 0.006, yaw)); else P.hide(eggsK[i]);
      }
      P.commit();
      state.progress = Math.min(1, t / 16);
      if (!done && t > 16) { done = true; k.log({ kind: 'beast', text: '看蚂蚁搬家' }); set({ title: '观蚁', text: '一只跟着一只，衔着白卵，从墙根旧穴往高处搬。怕是要下雨了。', lines: [yi.slice(1, 5), yi.slice(6, 10)], source: '《焦氏易林·震之蹇》（《东观汉记》引；《太平御览》卷九百四十七引作「蚁封户穴」）', choices: [{ id: 'done', label: '起身' }] }); }
      else if (!done && Math.floor(t * 2) !== Math.floor((t - dt) * 2)) k.emitAct();
    },
    input: { tap: () => { if (!done && t > 3) t = 16; return true; } },
    cmd(c) { if (c === 'done') k.exitAct(); },
  } as Act & { on(): boolean };
}

// ———————————————————————— 添草 ————————————————————————
function oxHay(k: Anlewo, F: Fauna): Act | null {
  const O = SITE.more.oxShed, c = Math.cos(O.yaw), s = Math.sin(O.yaw);
  const W = (lx: number, lz: number): [number, number] => [O.x + lx * c + lz * s, O.z - lx * s + lz * c];
  const by = W(1.4, 2.4), at = standNear(by[0], by[1]);
  if (!at) return null;
  const { state, set } = base(k);
  const ox = F.ox, trough = W(-0.5, -0.72), shedYaw = O.yaw + Math.PI;
  // 一抱草（拿在手里）、槽里的一堆、棚口的草捆
  const lump = (sx: number, sy: number, sz: number) => { const g = geo(sphere(1, 7, 5)); const p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const k2 = 1 + 0.18 * Math.sin(p.getX(i) * 9 + p.getZ(i) * 7) * Math.sin(p.getY(i) * 11); p.setXYZ(i, p.getX(i) * sx * k2, p.getY(i) * sy, p.getZ(i) * sz * k2); } g.computeVertexNormals(); return g; };
  const arm = new THREE.Mesh(lump(0.22, 0.11, 0.17), STRAW), pile = new THREE.Mesh(lump(0.55, 0.07, 0.14), STRAW), bale = new THREE.Mesh(lump(0.32, 0.22, 0.28), STRAW);
  arm.visible = pile.visible = false;
  const bp = W(1.75, 1.75); bale.position.set(bp[0], ground(bp[0], bp[1]) + 0.12, bp[1]); bale.rotation.y = O.yaw;
  pile.position.set(trough[0], ground(trough[0], trough[1]) + 0.55, trough[1]); pile.rotation.y = O.yaw;
  k.world.scene.add(arm, pile, bale);
  let step = 0, t = 0, eatT = 0, fedAt = -1e9, fly = -1;
  const end = closing(k, 'oxHay'), from = new THREE.Vector3();
  // 他站的地方就在棚口（清早王伯来牵牛、傍晚送牛回棚都站这里）：添草的时候村里人让开，王伯在一旁等他添完再牵
  const keep = room(1);
  const inShed = () => {
    const here = ox.present && !ox.hitched && Math.hypot(ox.x - W(-0.4, 0.45)[0], ox.z - W(-0.4, 0.45)[1]) < 1.6;
    // 槽里的草吃完了（一分半钟），或牛被牵走了：收起来
    if (pile.visible && k.act?.id !== 'oxHay' && (!here || performance.now() - fedAt > 90000)) { pile.visible = false; ox.eat = 0; }
    return here;
  };
  return {
    id: 'oxHay', name: '添草', anchor: V(bp[0], ground(bp[0], bp[1]) + 0.75, bp[1]), spot: { x: at[0], z: at[1], yaw: shedYaw }, radius: 2.2, state, noZoom: true,
    on: () => { keep.idle(k.player.pos.x, k.player.pos.z); return inShed(); },
    enter() {
      step = 0; t = 0; fly = -1;
      k.player.av.setHands('free');
      // 机位在棚的西边：看得见牛的侧影、它埋进槽里的头，人和草捆在右边（棚口南边隔着邻家的屋檐，从那里看过去多半幅都是檐底）
      // （竖着的屏窄：退远一些、看得偏右一些，牛与人都在画里）
      const tall = k.world.camera.aspect < 1, cam = tall ? W(-5.6, 2.9) : W(-4.3, 1.1), aim = tall ? W(0.5, 1.05) : W(0.25, 0.35);
      k.nav.setPose({ pos: V(cam[0], ground(cam[0], cam[1]) + 1.5, cam[1]), look: V(aim[0], ground(aim[0], aim[1]) + 0.78, aim[1]), fov: 48, yaw: 22, up: 10, down: 8 }, 1.5);
      set({ title: '添草', steps: ['抱草', '添进槽', '看它吃'], step: 0, hint: '棚口有一捆草', choices: [{ id: 'grab', label: '抱些草来', main: true }, { id: 'done', label: '罢' }] });
      ox.eat = 0;
      keep.set(0, k.player.pos.x, k.player.pos.z, CROUCH_R);
    },
    exit() { end.stop(); fly = -1; keep.leave(at[0], at[1]); arm.removeFromParent(); k.world.scene.add(arm); arm.visible = false; const av = k.player.av; av.reach('R', null); av.reach('L', null); av.bow = 0; av.setPose('stand'); if (step >= 2) k.log({ kind: 'beast', text: '给牛添草' }); },
    update(dt) {
      if (end.step(dt)) return;
      const av = k.player.av;
      t += dt;
      keep.set(0, k.player.pos.x, k.player.pos.z, CROUCH_R);
      if (step === 1) {
        // 蹲下去抱，起来，两手捧在胸前
        if (t < 1.0) { av.setPose('crouch', 0.8); av.reach('R', bale.position, { rate: 6 }); av.reach('L', bale.position, { rate: 6 }); }
        else if (!arm.visible) { arm.visible = true; av.joints.chest.add(arm); arm.position.set(0, -0.12, 0.28); av.setPose('stand', 0.8); k.sfxAt('swish', { x: bale.position.x, z: bale.position.z, vel: 0.3 }); set({ title: '添草', steps: ['抱草', '添进槽', '看它吃'], step: 1, hint: '', choices: [{ id: 'put', label: '添进槽里', main: true }, { id: 'done', label: '罢' }] }); }
        if (arm.visible) { const cpos = jpos(av.joints.chest, _c); av.reach('R', _v.copy(cpos).add(_w.set(Math.sin(k.player.yaw) * 0.3 + Math.cos(k.player.yaw) * 0.12, -0.15, Math.cos(k.player.yaw) * 0.3 - Math.sin(k.player.yaw) * 0.12)), { rate: 8 }); av.reach('L', _v.copy(cpos).add(_w.set(Math.sin(k.player.yaw) * 0.3 - Math.cos(k.player.yaw) * 0.12, -0.15, Math.cos(k.player.yaw) * 0.3 + Math.sin(k.player.yaw) * 0.12)), { rate: 8 }); }
      } else if (step === 2) {
        // 往前一送，撒进槽里；牛低下头嚼
        if (t < 0.9) { av.bow = 0.35 * Math.sin(Math.PI * t / 0.9); }
        // 出手：一抱草在空中划一道弧落进槽里
        if (t > 0.5 && t - dt <= 0.5) { arm.getWorldPosition(from); arm.removeFromParent(); k.world.scene.add(arm); arm.position.copy(from); arm.rotation.set(0, k.player.yaw, 0); fly = 0; av.reach('R', null); av.reach('L', null); k.sfxAt('swish', { x: trough[0], z: trough[1], vel: 0.35 }); }
        if (fly >= 0) {
          fly += dt;
          const u = Math.min(1, fly / 0.7);
          arm.position.lerpVectors(from, pile.position, u); arm.position.y += 0.75 * Math.sin(Math.PI * u); arm.rotation.x = 2.2 * u;
          if (u >= 1) { fly = -1; arm.visible = false; arm.rotation.set(0, 0, 0); pile.visible = true; fedAt = performance.now(); ox.eat = 1; eatT = 0; }
        }
        if (ox.eat > 0) { eatT += dt; if (Math.floor(eatT / 1.6) !== Math.floor((eatT - dt) / 1.6)) snd(k, 'munch', trough[0], trough[1], 0.45); if (eatT > 1.2 && eatT - dt <= 1.2) k.sfxAt('ox', { x: ox.x, z: ox.z, vel: 0.3 }); }
        if (t > 3.6 && state.step !== 2) { const text = '牛埋头槽里，舌头一卷便是一口草，嚼得咯吱响，鼻孔里喷出白气。'; set({ title: '添草', steps: ['抱草', '添进槽', '看它吃'], step: 2, text, choices: [{ id: 'done', label: '罢' }], done: true }); end.start(text, 8); }
      }
    },
    cmd(cn) {
      if (cn === 'done') { k.exitAct(); return; }
      if (cn === 'grab' && step === 0) { step = 1; t = 0; k.player.faceTo = Math.atan2(bale.position.x - k.player.pos.x, bale.position.z - k.player.pos.z); }
      if (cn === 'put' && step === 1 && arm.visible) { step = 2; t = 0; k.player.faceTo = Math.atan2(trough[0] - k.player.pos.x, trough[1] - k.player.pos.z); }
    },
  } as Act & { on(): boolean };
}

// ———————————————————————— 抱鸡（托事里走散的那只） ————————————————————————
function catchHen(k: Anlewo, F: Fauna): Act {
  const H = F.hens, spot = { x: 0, z: 0, yaw: 0 }, anchor = new THREE.Vector3(0, -100, 0);
  const { state, set } = base(k);
  const hand = new THREE.Object3D(), keep = room(1);
  let phase: 'catch' | 'carry' | 'put' | 'over' = 'catch', t = 0;
  const end = closing(k, 'henCatch');
  const show = () => {
    const home = H.lost.home, near = Math.hypot(k.player.pos.x - home.x, k.player.pos.z - home.z) < 6;
    set({ title: '抱鸡', hint: near ? '到乙家门前了，放它下来' : '抱着它，送回乙家门前', choices: [{ id: 'put', label: '放下', main: near, sub: near ? '这里便是乙家门前' : undefined }, { id: 'done', label: '罢' }] });
  };
  return {
    id: 'henCatch', name: '抱鸡', anchor, spot, radius: 2.0, state, free: true,
    on() {
      if (H.lost.state !== 'wander') return false;
      const b = H.strayBird();
      if (!b) return false;
      const p = k.player.pos, dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) || 1;
      spot.x = b.x + (dx / d) * 0.55; spot.z = b.z + (dz / d) * 0.55; spot.yaw = Math.atan2(-dx, -dz);
      anchor.set(b.x, ground(b.x, b.z) + 0.8, b.z);
      return true;
    },
    enter() {
      phase = 'catch'; t = 0;
      const av = k.player.av; av.setPose('crouch', 0.8); av.setHands('free');
      H.squat(true);
      set({ title: '抱鸡', hint: '它一蹲，不跑了' });
    },
    exit() {
      end.stop();
      keep.off();
      if (phase === 'carry') { H.carry(null); }
      hand.removeFromParent();
      const av = k.player.av; av.reach('R', null); av.reach('L', null); av.setPose('stand');
    },
    update(dt) {
      if (end.step(dt)) return;
      t += dt;
      const av = k.player.av;
      // 蹲着抱它、放它的那一会儿，村里人让开（抱着走路时不用：走着的人自己会让）
      if (phase === 'catch' || (phase === 'put' && t < 1.2)) keep.set(0, k.player.pos.x, k.player.pos.z, CROUCH_R); else keep.off();
      if (phase === 'catch') {
        const b = H.strayBird();
        if (b) { av.reach('R', _v.set(b.x, ground(b.x, b.z) + 0.15, b.z), { rate: 6 }); av.reach('L', _v.set(b.x, ground(b.x, b.z) + 0.12, b.z), { rate: 6 }); }
        if (t > 1.1) {
          // 抱起来：挂在胸前一点，两手托着
          av.joints.chest.add(hand); hand.position.set(0, -0.2, 0.26); hand.rotation.set(0, 0, 0);
          H.squat(false); H.carry(hand); av.setPose('stand', 0.8);
          k.sfxAt('flap', { x: k.player.pos.x, z: k.player.pos.z, vel: 0.35 }); k.sfxAt('hen', { x: k.player.pos.x, z: k.player.pos.z, vel: 0.35 });
          phase = 'carry'; show();
        }
      } else if (phase === 'carry') {
        const cpos = hand.getWorldPosition(_c), y = k.player.yaw, rx = -Math.cos(y), rz = Math.sin(y);
        av.reach('R', _v.set(cpos.x + rx * 0.1, cpos.y - 0.06, cpos.z + rz * 0.1), { rate: 10 });
        av.reach('L', _w.set(cpos.x - rx * 0.1, cpos.y - 0.06, cpos.z - rz * 0.1), { rate: 10 });
        if (Math.floor(t) !== Math.floor(t - dt)) show();
      } else if (phase === 'put') {
        if (t > 0.9 && t - dt <= 0.9) {
          H.carry(null); hand.removeFromParent(); av.reach('R', null); av.reach('L', null); av.setPose('stand', 0.8);
          if (H.lost.state === 'back') { phase = 'over'; k.log({ kind: 'beast', text: '把走散的鸡送回乙家' }); set({ title: '抱鸡', text: '一落地，它扑扑翅膀，咯咯两声，钻回鸡群去了。', choices: [{ id: 'done', label: '罢' }], done: true }); end.start('', 5); }
          else {
            // 乙家在哪一边：从行者此刻站的地方说（+x 东，+z 南）
            const home = H.lost.home, dx = home.x - k.player.pos.x, dz = home.z - k.player.pos.z, ew = dx > 0 ? '东' : '西', ns = dz > 0 ? '南' : '北';
            const dir = Math.abs(dx) > 2 * Math.abs(dz) ? ew : Math.abs(dz) > 2 * Math.abs(dx) ? ns : ew + ns;
            phase = 'over'; set({ title: '抱鸡', text: `才落地，它又踱开了。乙家在${dir}边，它的同伴都在那家门前。`, choices: [{ id: 'done', label: '罢' }] }); end.start('', 7);
          }
        }
      }
    },
    cmd(c) {
      if (c === 'done') { k.exitAct(); return; }
      if (c === 'put' && phase === 'carry') { phase = 'put'; t = 0; k.player.av.setPose('crouch', 0.8); }
    },
  } as Act & { on(): boolean };
}

// ———————————————————————— 接线：生灵要总装那边给的几样；过一夜；存档 ————————————————————————
function wire(k: Anlewo, F: Fauna) {
  F.hook.ripple = (x, z, s) => k.land.ripple(x, z, s);
  F.hook.splash = (x, y, z, n) => k.fx?.burst('splash', new THREE.Vector3(x, y, z), n);
  F.hook.note = (t) => k.note(t);
  F.hook.loop = (name, level, at) => k.events.loop?.(name, level, at);
  F.fish.ripple = (x, z, s) => k.land.ripple(x, z, s);
  F.fish.splash = (x, y, z, n) => k.fx?.burst('splash', new THREE.Vector3(x, y, z), n ?? 5);
  // 自家鸡埘的蛋：每天两三个，存在 'beasts' 那一份里
  const lay = (day: number) => {
    const m = mem(k).eggs;
    if (m && m.day === day) F.hens.newLay(day, m.n, m.laid, m.taken);
    else { const n = 1 + ((day * 7 + 3) % 3 === 0 ? 0 : 1) + ((day * 13 + 5) % 4 === 0 ? 1 : 0); F.hens.newLay(day, n, 0, 0); saveEggs(k, F); }
  };
  lay(k.day);
  k.onDay.push((d) => lay(d));
  F.hens.onLaid = () => saveEggs(k, F);
  // 难得一见的：头一回看见，画面下方浮一句（一天一回）
  const seen = new Map<string, number>();
  const geese = PAIRS.find((p) => p.b === '旅雁两三行');
  F.sky.onSight = (w) => {
    if (seen.get(w) === k.day) return;
    seen.set(w, k.day);
    if (w === 'geese' && geese) k.note(`${geese.a}，${geese.b}。——邵雍《${geese.from}》`);
    else if (w === 'crows') k.note('寒鸦阵阵，落向北坡林中。');
    else if (w === 'crane') k.note('一对白鹤沿伊水飞去。');
  };
}

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Vector3(), _h = new THREE.Vector3(), _m = new THREE.Matrix4();

export function create(k: Anlewo): Act[] {
  const F = faunaOf(k);
  if (!F) return [];
  try { wire(k, F); } catch (e) { console.warn('生灵的接线没接上', e); }
  const out: Array<Act | null> = [];
  for (const mk of [feedHens, eggs, feedFish, petDog, teaseCat, herdDucks, (kk: Anlewo) => ants(kk), oxHay, catchHen] as Array<(k: Anlewo, F: Fauna) => Act | null>) {
    try { out.push(mk(k, F)); } catch (e) { console.warn('与生灵的事有一件没备好', e); }
  }
  return out.filter((a): a is Act => !!a);
}
