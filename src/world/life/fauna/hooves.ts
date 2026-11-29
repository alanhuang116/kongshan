/**
 * 蹄子踩着地走：牛、水牛、驴的四条腿（ox.ts 与 fauna/donkey.ts 用；狗、猫、羊还是 quad.ts 里按角度摆的那一套）。
 *   蹄子记的是世界里的位置：踩下去就钉在那一点上，身子往前走、转弯、忽快忽慢，它都不跟着滑；到时候抬起来，
 *   迈到「踩在那里的工夫过了一半时，正好在腿根底下」的那一点再踩下。站定以后，落得太远的一只一只挪回来。
 *   一条腿是三件：上节、下节、蹄。知道了腿根与蹄腕（蹄的上头）在哪，当中那个关节就解得出来——前腿的腕往前、后腿的飞节往后；
 *   三件首尾相接，不管什么样子都不会散开。踩着地时腿差不多是直的：腿根在身子里上下活动几厘米（肩胛、髋本来就是活动的）。
 *   步态：慢走四拍（左后、左前、右后、右前），快起来成了小跑（对角的两条一起）；越快步幅越大、踩地的工夫越短。
 *   卧下：先跪前腿、再落后身；起来反过来。卧着时前腿折在胸前、后腿顺着身子朝前放。
 * 长度都按一倍大小写，s 是这一头的大小。腿的次序：左前、右前、左后、右后（左是身子的 +x）。
 */
import * as THREE from 'three';
import { trs } from '../rig';

export interface LegDims {
  /** 腿根在身子里的位置（身子自己的坐标；x 取一侧） */ root: [number, number, number];
  /** 蹄子踩在哪（离身子正中：左右、前后） */ foot: [number, number];
  /** 上节、下节多长，蹄多高 */ a: number; b: number; h: number;
  /** 当中的关节往哪边弯（前腿 1 往前，后腿 -1 往后）；踩着地时弯多少（弧度） */ bend: 1 | -1; flex: number;
  /** 卧着时蹄腕在身子里的哪里、腿根挪多少（x 都取一侧） */ fold: [number, number, number]; foldRoot: [number, number, number];
}
export interface HoofDims {
  front: LegDims; hind: LegDims;
  /** 站着时各腿再往前后错开一点（四条腿齐齐地立着像桌子腿） */ stance: [number, number, number, number];
  /** 步幅（一个来回走多远）、踩地的工夫占几成：都看走得多快（米/秒） */ stride(v: number): number; duty(v: number): number;
  /** 从多快起由慢走换成小跑、到多快全成了小跑 */ trot: [number, number];
  /** 抬多高（走、跑） */ lift: [number, number];
}

interface Foot {
  /** 蹄底正中此刻在世界里的位置；脚下那一点的地有多高 */ x: number; y: number; z: number; g: number;
  /** 抬着没有；是不是站定时挪的一小步（按时间走，不按步相）；走到几成、这一步从步相的几成起 */ up: boolean; own: boolean; s: number; s0: number; dur: number;
  /** 从哪迈到哪 */ fx: number; fy: number; fz: number; tx: number; ty: number; tz: number;
  /** 腿根上下挪了多少（不含大小）、蹄子往后翻多少、刚踩下多久 */ d: number; pitch: number; down: number;
}
/** 慢走、小跑：每条腿从步相的几成处踩下 */
const WALK = [0.25, 0.75, 0, 0.5], TROT = [0.5, 1, 0, 0.5];
/** 站定后离该站的地方多远才挪（米）、挪一小步多久（秒） */
const SETTLE = 0.11, STEP_T = 0.36;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const sm = (k: number) => { k = k < 0 ? 0 : k > 1 ? 1 : k; return k * k * (3 - 2 * k); };
const frac = (v: number) => v - Math.floor(v);
const wrap = (a: number) => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };
const R = new THREE.Vector3(), K = new THREE.Vector3(), J = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), W = new THREE.Vector3(), P = new THREE.Vector3(), H = new THREE.Vector3(), N = new THREE.Vector3();
const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();

/** 把一件沿 −y 长的东西摆成从 at 起、朝 dir（单位向量）垂下去；side 是它该朝着的左右方向 */
function hang(out: THREE.Matrix4, at: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3, s: number) {
  ay.copy(dir).negate();
  ax.copy(side).addScaledVector(ay, -side.dot(ay));
  if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0).addScaledVector(ay, -ay.x);
  ax.normalize(); az.crossVectors(ax, ay);
  out.makeBasis(ax, ay, az).scale(N.set(s, s, s)).setPosition(at);
}

export class Hooves {
  readonly feet: Foot[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, g: 0, up: false, own: false, s: 0, s0: 0, dur: STEP_T, fx: 0, fy: 0, fz: 0, tx: 0, ty: 0, tz: 0, d: 0, pitch: 0, down: 1 }));
  /** 步相（走过几个步幅）、此刻多快（慢慢跟上）、是小跑的几成 */
  phase = 0; speed = 0; trot = 0;
  /** 四蹄踩着的地：平均多高、身子该俯仰侧滚多少（头朝下坡为正、左高为正） */
  ground = NaN; pitch = 0; roll = 0;
  /** 身子随步子的起落（米，不含大小） */
  bob = 0;
  /** 哪条腿虚点着（打盹时一条后腿只用蹄尖点地）：各 0…1 */
  tip: [number, number, number, number] = [0, 0, 0, 0];
  /** 迈开一步、踩下一步时叫一声（哪条腿、走得多快） */
  onStep: ((i: number, v: number) => void) | null = null;
  private turn = 0; private lx = NaN; private lz = 0; private lyaw = 0; private span: number; private base: number;

  constructor(readonly D: HoofDims, readonly s = 1) {
    const f = D.front, h = D.hind;
    this.base = f.foot[1] - h.foot[1];
    this.span = Math.hypot((f.foot[0] + h.foot[0]) / 2, this.base / 2);
  }
  private leg(i: number) { return i < 2 ? this.D.front : this.D.hind; }
  private side(i: number) { return i % 2 ? -1 : 1; }

  /** 从头摆过：四只蹄都落在各自该站的地方（刚出现、一下子挪到远处时） */
  reset(x: number, z: number, yaw: number, at: (x: number, z: number) => number) {
    this.lx = x; this.lz = z; this.lyaw = yaw; this.speed = this.turn = this.bob = this.trot = 0;
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i]; this.home(i, x, z, yaw, true);
      f.x = H.x; f.z = H.z; f.g = f.y = at(H.x, H.z); f.up = f.own = false; f.s = f.s0 = f.pitch = 0; f.down = 1;
    }
    this.ground = NaN; this.level(1);
  }
  /** 照着另一头的样子（骑的那一份换上、换回时：蹄子、步相都接着它的来，看不出换过） */
  like(o: Hooves) {
    for (let i = 0; i < 4; i++) Object.assign(this.feet[i], o.feet[i]);
    this.phase = o.phase; this.speed = o.speed; this.trot = o.trot; this.turn = o.turn; this.ground = o.ground; this.pitch = o.pitch; this.roll = o.roll; this.bob = o.bob;
    this.lx = o.lx; this.lz = o.lz; this.lyaw = o.lyaw;
  }
  /** 第 i 只蹄此刻该在哪（写进 H 的 x、z）；still：站着时各腿错开的那一点也算上 */
  private home(i: number, x: number, z: number, yaw: number, still: boolean) {
    const L = this.leg(i), s = this.s, hx = this.side(i) * L.foot[0] * s, hz = (L.foot[1] + (still ? this.D.stance[i] : 0)) * s, c = Math.cos(yaw), n = Math.sin(yaw);
    H.set(x + hx * c + hz * n, 0, z - hx * n + hz * c);
  }
  /** t 秒以后第 i 只蹄的腿根底下在哪：照此刻的快慢与转身往前推 */
  private ahead(i: number, x: number, z: number, yaw: number, t: number) {
    const d = clamp(this.turn * t, -1, 1), m = yaw + d / 2, v = this.speed;
    this.home(i, x + Math.sin(m) * v * t, z + Math.cos(m) * v * t, yaw + d, false);
  }
  private raise(f: Foot, own: boolean, s0 = 0) { f.up = true; f.own = own; f.s = 0; f.s0 = s0; f.fx = f.x; f.fy = f.y; f.fz = f.z; }

  /**
   * 身子此刻在 (x, z)、朝 yaw：让蹄子跟上。at 是脚下的地有多高。
   * 快慢、转身都从身子真挪了多少算出来，不用另外告诉它。
   */
  step(dt: number, x: number, z: number, yaw: number, at: (x: number, z: number) => number) {
    const s = this.s, D = this.D;
    if (Number.isNaN(this.lx)) { this.reset(x, z, yaw, at); return; }
    if (!(dt > 1e-5)) return;
    const dx = x - this.lx, dz = z - this.lz, dy = wrap(yaw - this.lyaw);
    // 一下子挪到远处（换处、没人看着时直接放过去）：不是走过去的
    if (Math.hypot(dx, dz) > 1.6 * s || Math.abs(dy) > 1.3) { this.reset(x, z, yaw, at); return; }
    this.lx = x; this.lz = z; this.lyaw = yaw;
    const go = Math.max(0, dx * Math.sin(yaw) + dz * Math.cos(yaw)), k = Math.min(1, dt * 9);
    // （忽然停下——撞着墙、被挡住：立刻跟着落下来，不然蹄子悬在半空等着）
    this.speed += (go / dt - this.speed) * (go / dt < this.speed * 0.4 ? Math.min(1, dt * 30) : k); this.turn += (dy / dt - this.turn) * k;
    if (this.speed < 0.02) this.speed = 0;
    // 原地转身也要迈步：把转的那一点折成走的路
    const u = Math.hypot(this.speed, this.turn * this.span * s) / s, moving = u > 0.07;
    const S = D.stride(u) * s, beta = D.duty(u), T = S / Math.max(u * s, 0.07);
    this.trot += (sm((u - D.trot[0]) / (D.trot[1] - D.trot[0])) - this.trot) * Math.min(1, dt * 4);
    if (moving) this.phase += Math.hypot(go, dy * this.span * s) / S;
    const reach = (beta * S) / 2 + 0.14 * s;
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i];
      f.down += dt;
      if (f.up && f.own) {
        // 按时间走的一小步：落到此刻该站的地方
        f.s = Math.min(1, f.s + dt / f.dur);
        if (moving) this.ahead(i, x, z, yaw, (1 - f.s) * f.dur + 0.5 * beta * T); else this.home(i, x, z, yaw, true);
        this.swing(f, at, f.s, dt);
        if (f.s >= 1) this.land(i, f);
        continue;
      }
      if (moving) {
        const ph = frac(this.phase - lerp(WALK[i], TROT[i], this.trot));
        // 抬起来的要迈完才落：快慢一变，踩地的工夫跟着变，刚抬起来的会又算成「还踩着」——那时就落下，是一下子跳到落脚点上
        if (ph >= beta || (f.up && ph > beta * 0.5)) {
          const q = Math.max(0, (ph - beta) / (1 - beta));
          if (!f.up) { if (q < 0.88) this.raise(f, false, q); else continue; }
          f.s = Math.max(f.s, clamp((q - f.s0) / (1 - f.s0), 0, 1));
          this.ahead(i, x, z, yaw, ((1 - q) * (1 - beta) + beta / 2) * T);
          this.swing(f, at, f.s, dt);
        } else if (f.up) {
          if (f.s > 0.85) this.land(i, f);
          else { this.raise(f, true); f.dur = 0.5 * STEP_T; }
        } else {
          // 踩着：快抬起来时蹄跟先离地。落得太远了（忽然转身、忽然停了又走）就先迈一步赶上来
          f.pitch += (0.32 * sm((ph / beta - 0.78) / 0.22) - f.pitch) * Math.min(1, dt * 22);
          this.home(i, x, z, yaw, false);
          if (Math.hypot(f.x - H.x, f.z - H.z) > reach) { this.raise(f, true); f.dur = Math.min(STEP_T, 0.5 * (1 - beta) * T + 0.1); }
        }
      } else if (f.up) { this.raise(f, true); f.dur = STEP_T; }
      else {
        f.pitch = Math.max(0, f.pitch - dt * 2);
        this.home(i, x, z, yaw, true);
        // 站定了：离该站的地方远了才挪，一回只挪一只
        if (Math.hypot(f.x - H.x, f.z - H.z) > SETTLE * s && !this.feet.some((o) => o.up)) { this.raise(f, true); f.dur = STEP_T; }
      }
    }
    // 起落：一个步幅两回，踩得最实的那一刻最低；小跑时大一些
    const want = -Math.cos((this.phase - beta / 2) * Math.PI * 4) * lerp(0.009, 0.026, this.trot) * Math.min(1, this.speed / (0.4 * s));
    this.bob += (want - this.bob) * Math.min(1, dt * 20);
    this.level(Math.min(1, dt * 9));
  }
  /** 迈着：从 f 迈到 H（此刻算出来的落脚点），走到 q 成。一抬起来就跟得上身子（不然腿先往后拖一截），落下时软软地停住 */
  private swing(f: Foot, at: (x: number, z: number) => number, q: number, dt: number) {
    const e = q - q * q + q * sm(q), up = lerp(this.D.lift[0], this.D.lift[1], this.trot) * this.s * (f.own ? 0.6 : 1);
    f.tx = H.x; f.tz = H.z; f.ty = at(H.x, H.z);
    f.x = lerp(f.fx, f.tx, e); f.z = lerp(f.fz, f.tz, e);
    f.g = lerp(f.g, f.ty, Math.min(1, e + 0.02));
    f.y = lerp(f.fy, f.ty, e) + up * Math.sin(Math.PI * q);
    const want = (f.own ? 0.15 : 0.32) * (1 - q) + (f.own ? 0.5 : 0.95) * Math.sin(Math.PI * q) * (1 - 0.3 * q);
    f.pitch += (want - f.pitch) * Math.min(1, dt * 26);
  }
  private land(i: number, f: Foot) {
    f.up = f.own = false; f.s = f.s0 = 0; f.down = 0;
    f.x = f.tx; f.z = f.tz; f.y = f.g = f.ty;
    this.onStep?.(i, this.speed);
  }
  /** 身子照着四蹄踩着的地摆平：高低、俯仰、侧滚（k 是这一回跟上几成） */
  private level(k: number) {
    const f = this.feet, s = this.s, fr = (f[0].g + f[1].g) / 2, hi = (f[2].g + f[3].g) / 2, wide = (this.D.front.foot[0] + this.D.hind.foot[0]) * s;
    const g = (fr + hi) / 2, p = clamp(-Math.atan2(fr - hi, this.base * s), -0.32, 0.32), r = clamp(0.6 * Math.atan2((f[0].g + f[2].g - f[1].g - f[3].g) / 2, wide), -0.14, 0.14);
    if (Number.isNaN(this.ground) || k >= 1) { this.ground = g; this.pitch = p; this.roll = r; return; }
    this.ground += (g - this.ground) * k; this.pitch += (p - this.pitch) * k; this.roll += (r - this.roll) * k;
  }

  /**
   * 第 i 条腿的三件摆在哪（写进 out）。B 是身子的世界矩阵，lie 是这一头卧下几成（前腿、后腿各自的）。
   * 返回当中那个关节的位置（测试量三件接没接着用）。
   */
  solve(i: number, B: THREE.Matrix4, lie: number, out: { a: THREE.Matrix4; b: THREE.Matrix4; h: THREE.Matrix4 }): THREE.Vector3 {
    const L = this.leg(i), f = this.feet[i], s = this.s, sx = this.side(i), a = L.a * s, b = L.b * s, h = L.h * s, tip = this.tip[i];
    B.extractBasis(X, Y, Z); X.normalize(); Y.normalize(); Z.normalize();
    R.set(sx * L.root[0], L.root[1], L.root[2]).applyMatrix4(B);
    // 蹄腕：蹄底往上一蹄高；蹄子往后翻时它往前上去
    const pt = f.pitch + 0.85 * tip;
    W.copy(Z).setY(0).normalize();
    K.set(f.x, f.y, f.z).addScaledVector(W, h * Math.sin(pt) + 0.05 * s * tip); K.y += h * Math.cos(pt);
    H.set(0, -Math.cos(pt), 0).addScaledVector(W, -Math.sin(pt));
    // 踩着地时腿差不多是直的：腿根上下挪一点，凑到站着时那么长（抬着时留着抬起来那一刻的）
    const len = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(L.flex));
    if (!f.up && tip < 0.01) {
      P.copy(K).sub(R);
      const up = P.dot(Y), side2 = P.lengthSq() - up * up;
      const want = clamp((up + Math.sqrt(Math.max(len * len - side2, 0.36 * len * len))) / s, -0.13, 0.08);
      f.d = lerp(f.d, want, Math.min(1, 0.25 + f.down * 8));
    }
    if (lie > 0.001) {
      // 卧下：蹄腕、腿根一起挪到折起来的那一处
      const e = sm(lie);
      P.set(sx * L.fold[0], L.fold[1], L.fold[2]).applyMatrix4(B); K.lerp(P, e);
      R.addScaledVector(Y, f.d * s * (1 - e));
      R.addScaledVector(X, sx * L.foldRoot[0] * s * e).addScaledVector(Y, L.foldRoot[1] * s * e).addScaledVector(Z, L.foldRoot[2] * s * e);
    } else R.addScaledVector(Y, f.d * s);
    // 两头都有了：解当中的关节。够不着（或太近）时腿根跟过去一点——它在身子里头，看不见；三件总是接着的
    P.copy(K).sub(R);
    let d = P.length() || 1e-4;
    P.multiplyScalar(1 / d);
    const far = (a + b) * 0.9995, near = Math.abs(a - b) + 0.02 * s;
    if (d > far || d < near) { d = clamp(d, near, far); R.copy(K).addScaledVector(P, -d); }
    const c = (a * a - b * b + d * d) / (2 * d), o = Math.sqrt(Math.max(0, a * a - c * c));
    // 往前（后）弯；卧着时略往外撇一点
    W.copy(Z).multiplyScalar(L.bend).addScaledVector(X, sx * 0.35 * sm(lie));
    W.addScaledVector(P, -W.dot(P)).normalize();
    J.copy(R).addScaledVector(P, c).addScaledVector(W, o);
    hang(out.a, R, W.copy(J).sub(R).normalize(), X, s);
    W.copy(K).sub(J).normalize();
    hang(out.b, J, W, X, s);
    // 卧着时蹄子顺着下节（站着时平平地踩着）
    if (lie > 0.001) H.lerp(W, 0.85 * sm(lie)).normalize();
    hang(out.h, K, H, X, s);
    return J;
  }
}

/** 卧下的两段：先前后后（起来时反过来，就是先后后前）。l 是卧下几成（0…1），给出前身、后身各落了几成 */
export const kneel = (l: number): [number, number] => [sm(l / 0.62), sm((l - 0.38) / 0.62)];
/** 身子的世界矩阵：按四蹄踩着的地放平，加上起落与卧下那一截（drop 是全卧下时落多少） */
export function bodyMatrix(out: THREE.Matrix4, x: number, z: number, yaw: number, H: Hooves, o: { lie?: number; drop?: number; tilt?: number; pitch?: number } = {}): THREE.Matrix4 {
  const s = H.s, [f, h] = kneel(o.lie ?? 0), drop = (o.drop ?? 0) * s, half = (H.D.front.root[2] - H.D.hind.root[2]) * s;
  const sink = Math.asin(clamp(((f - h) * drop) / half, -0.6, 0.6));
  return trs(out, x, H.ground + H.bob * s - ((f + h) / 2) * drop, z, yaw, H.pitch + sink + (o.pitch ?? 0), H.roll + (o.tilt ?? 0) * ((f + h) / 2), s);
}
