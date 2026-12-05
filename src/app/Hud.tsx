import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import { PLACES } from '../world/site';
import ExitConfirm from './ExitConfirm';
import { GuaGlyph } from './Gua';
import { branchOf, cn } from './calendar';
import { ensureJSSDK, exitToMiniProgram, isInMiniProgram } from './miniprogram';
import { useBrush, useGlyphKey } from './face';
import { doAct, getKs, openSheet, setRun, setStick, SUN, toggleMenu } from './ks';
import { hasSheet } from './sheets/extra';
import { patch, saved, ui, useStore, type Sheet } from './store';
import { XIAOXI, YUE } from './texts';
import { useNoGesture } from './touch';

const coarse = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/**
 * 画面上的标记：近处可以做的事，各是一枚小小的签，签下一根细线指着那样东西。位置每帧直接写到元素上（不经过 React）。
 * 走近了的那一枚添一点朱砂，并写上怎么做（按 E / 轻点）；点哪一枚，人就走过去做。
 * 签多了互相压着时（同一处有好几件事：碓房的「舂米」与「柱子」、牛棚的「骑牛」与「添草」）：远的那枚贴着挡它的那枚往上挪，
 * 签下那根线跟着拉长，仍指着那样东西（线可以从别的签旁边过）；挪得太高还放不下的，才只留近的那一枚。
 * 也不压在右上那一条、简册、摇杆、「疾」、做事的印与走法的提示底下。
 * 一枚键只有签那一块（高四十四像素，手指点得准），签下的线不接点击——叠着的几枚各点各的。
 * 走近了的那件事若不在画面里（在身后、或被挡着），下面另出一枚签。
 */
const KEEP_CLEAR = '.corner-bar, .menu, .stick, .run-key, .act-key, .walk-hint:not(.is-gone), .notes .note, .sky-card, .carry:not(.is-hidden) .carry-hint, .tg-key, .tg-panel';
/** 签底离那一点多高（线长）；压着了至多往上挪多少、与下面那枚隔开多少；一枚键在签底上下各占多少（合起来四十四） */
const STEM = 14, LIFT = 124, APART = 2, KEY_UP = 35, KEY_DOWN = 9;
/** 一枚签：它的元素（stem 是签下的线与那一点，line 是线），与上一回写下去的样子（变了才写） */
interface Mk { el: HTMLElement; stem: HTMLElement | null; line: HTMLElement | null; id: string; w: number; on: boolean; near: boolean; op: string; tf: string; st: string; sh: string }

/** 签的清单只在事的清单变了时才重排（走近、走开一件事不重排这八十来枚） */
const MarkerList = memo(function MarkerList({ list, touch }: { list: Array<{ id: string; label: string }>; touch: boolean }) {
  return (
    <>
      {list.map((m) => (
        <button key={m.id} data-id={m.id} className="mk" onClick={() => doAct(m.id)} data-testid={`mk-${m.id}`} tabIndex={-1}>
          <span className="mk-tag"><i aria-hidden /><span>{m.label}</span><em>{touch ? '轻点' : '按 E'}</em></span>
          <b className="mk-stem" aria-hidden><i /></b>
        </button>
      ))}
    </>
  );
});

function Markers({ touch }: { touch: boolean }) {
  const box = useRef<HTMLDivElement>(null), prompt = useRef<HTMLButtonElement>(null);
  const [list, setList] = useState<Array<{ id: string; label: string }>>([]);
  const near = useStore(ui, (s) => s.near);
  // 这一段每帧都跑。手机上最费的是一枚枚去读写样式、写了又读（逼着浏览器当场重排），所以：
  //   读（屏宽、界面占着的地方、签的宽）一律在写之前、隔一阵才读一回；写只写变了的；看不见的签不碰，也不占一层（见 hud.css 的 .mk.is-on）
  useEffect(() => {
    let raf = 0, sig = '', frame = 0, W = innerWidth;
    let mks: Mk[] = [];
    // 已经摆下的键（连着界面上占着的地方）：[左, 右, 上, 下]
    type Box = [number, number, number, number];
    const order: number[] = [], keys: Box[] = [];
    let clear: Box[] = [];
    const over = (a: Box[], x0: number, x1: number, y0: number, y1: number): Box | null => { for (const p of a) if (x0 < p[1] && x1 > p[0] && y0 < p[3] && y1 > p[2]) return p; return null; };
    let promptOn = false, fresh = false;
    const hide = (m: Mk) => { if (m.on) { m.on = false; m.op = '0'; m.el.style.opacity = '0'; m.el.classList.remove('is-on'); } };
    // 屏变了尺寸：下一帧重新量；字体到了：签的宽重新量
    const again = () => { frame = 0; }, refont = () => { fresh = true; };
    window.addEventListener('resize', again);
    document.fonts?.addEventListener?.('loadingdone', refont);
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const k = getKs(), el = box.current;
      if (!k || !el) return;
      const ms = k.markers;
      // 事的清单变了（世界后来又添了几件）：重排一遍，排好了再摆
      const s = `${ms.length}:${ms[0]?.id ?? ''}:${ms[ms.length - 1]?.id ?? ''}`;
      if (s !== sig) { sig = s; mks = []; setList(ms.map((m) => ({ id: m.id, label: m.label }))); return; }
      // —— 先读 ——
      if (mks.length !== ms.length) {
        const kids = [...el.children] as HTMLElement[];
        if (kids.length !== ms.length) return;
        mks = kids.map((c) => ({ el: c, stem: c.lastElementChild as HTMLElement | null, line: (c.lastElementChild?.firstElementChild ?? null) as HTMLElement | null, id: c.dataset.id ?? '', w: 0, on: false, near: false, op: '0', tf: '', st: '', sh: '' }));
        fresh = true;
      }
      // 走近了的那一枚放大着，量出来不是平常的宽：先不量，等它走开再说
      if (fresh) { fresh = mks.some((m) => m.near); for (const m of mks) if (!m.near) m.w = m.el.offsetWidth || 60; }
      if (frame++ % 20 === 0) {
        W = innerWidth;
        // 界面上的几样东西占着的地方
        clear = [];
        for (const n of document.querySelectorAll<HTMLElement>(KEEP_CLEAR)) {
          const r = n.getBoundingClientRect();
          if (r.width < 2 || r.height < 2 || getComputedStyle(n).opacity === '0') continue;
          clear.push([r.left - 6, r.right + 6, r.top - 6, r.bottom + 6]);
        }
      }
      // —— 再写 ——
      // 抬着头看天的时候（往上拖过了平时的最低处）：画里的小签、下面那一枚都不出，天上干干净净
      const up = k.nav.pitch < -0.3;
      // 先摆走近了的那一枚，再由近及远；与已经摆下的压着了就往上挪，挪不开就不出
      order.length = 0;
      for (let i = 0; i < mks.length; i++) { if (!up && ms[i].visible && ms[i].id === mks[i].id) order.push(i); else hide(mks[i]); }
      order.sort((a, b) => (ms[a].near ? -1 : ms[b].near ? 1 : ms[a].dist - ms[b].dist));
      keys.length = 0;
      for (const c of clear) keys.push(c);
      let nearSeen = false;
      for (const i of order) {
        const m = ms[i], c = mks[i];
        const w = c.w || 60;
        // 贴着屏边的：签往里挪，不让屏边裁掉半个字；签下那根线仍指着那样东西
        const ww = m.near ? w + 46 : w, half = ww / 2 + 8, cx = Math.max(half, Math.min(W - half, m.x));
        const x0 = cx - ww / 2 - 6, x1 = cx + ww / 2 + 6;
        // 先照着那一点摆；键压着了别的键（或界面上的东西），就挪到它上头，再看上头还压不压着
        let by = m.y - STEM, hit = over(clear, m.x - 6, m.x + 6, m.y - 6, m.y + 4);
        for (let n = 0; !hit && n < 5; n++) {
          const p = over(keys, x0, x1, by - KEY_UP, by + KEY_DOWN);
          if (!p) break;
          by = p[2] - KEY_DOWN - APART;
          if (n === 4 || m.y - STEM - by > LIFT || by - KEY_UP < 6) hit = p;
        }
        // 挪得太高了、那一点压在界面底下：不出
        if (hit) { hide(c); continue; }
        const lift = m.y - STEM - by;
        keys.push([x0, x1, by - KEY_UP, by + KEY_DOWN]);
        if (m.near) nearSeen = true;
        const st = c.el.style;
        const tf = `translate3d(${cx.toFixed(1)}px, ${(by + KEY_DOWN).toFixed(1)}px, 0) translate(-50%, -100%)`;
        if (c.tf !== tf) { c.tf = tf; st.transform = tf; }
        // 远的淡一些；走近了的那个是实的
        const op = m.near ? '1' : (Math.round(Math.max(0.56, Math.min(0.9, 1.25 - m.dist / 18)) * 20) / 20).toFixed(2);
        if (c.op !== op) { c.op = op; st.opacity = op; }
        if (!c.on) { c.on = true; c.el.classList.add('is-on'); }
        if (c.near !== m.near) { c.near = m.near; c.el.classList.toggle('is-near', m.near); }
        if (c.stem && c.line) {
          // 那一点始终在那样东西上；往上挪了多少，线就往上拉长多少（用缩放，不改高度——改高度每帧都要重排一回）
          const dx = Math.max(-ww / 2 + 8, Math.min(ww / 2 - 8, m.x - cx));
          const t = Math.abs(dx) > 0.5 || lift > 0.5 ? `translate(${dx.toFixed(1)}px, ${lift.toFixed(1)}px)` : '', tall = lift > 0.5 ? `scaleY(${((lift + STEM) / STEM).toFixed(3)})` : '';
          if (c.st !== t) { c.st = t; c.stem.style.transform = t; }
          if (c.sh !== tall) { c.sh = tall; c.line.style.transform = tall; }
        }
      }
      const pr = prompt.current, on = !nearSeen && !!k.near && !up;
      if (pr && promptOn !== on) { promptOn = on; pr.classList.toggle('is-on', on); }
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', again); document.fonts?.removeEventListener?.('loadingdone', refont); };
  }, []);
  return (
    <>
      <div className="markers" ref={box}><MarkerList list={list} touch={touch} /></div>
      <button className="prompt" ref={prompt} onClick={() => doAct()} data-testid="use" data-thing={near?.id ?? ''} tabIndex={near ? 0 : -1}>
        <span className="mk-tag"><i aria-hidden /><span>{near?.label ?? ''}</span><em>{touch ? '轻点' : '按 E'}</em></span>
      </button>
    </>
  );
}

/** 摇杆（触屏）：屏幕底下居中的一圈下凹底座，里面一枚凸起的钮；按住往哪边推，人就往哪边走；推到头是快走。 */
function Stick() {
  const base = useRef<HTMLDivElement>(null), knob = useRef<HTMLElement>(null);
  useNoGesture(base);
  const id = useRef<number | null>(null);
  const set = (e: React.PointerEvent | null) => {
    const b = base.current, kn = knob.current;
    if (!b || !kn) return;
    if (!e) { kn.style.transform = 'translate(-50%, -50%)'; b.classList.remove('is-on'); setStick(0, 0); return; }
    const r = b.getBoundingClientRect(), R = r.width / 2;
    const x = (e.clientX - (r.left + R)) / R, y = (e.clientY - (r.top + R)) / R;
    const l = Math.hypot(x, y), m = Math.min(1, l), ux = l > 1e-4 ? x / l : 0, uy = l > 1e-4 ? y / l : 0;
    kn.style.transform = `translate(calc(-50% + ${(ux * m * R * 0.62).toFixed(1)}px), calc(-50% + ${(uy * m * R * 0.62).toFixed(1)}px))`;
    // 中间留一小圈不动的；往上推是往前
    const k = m < 0.14 ? 0 : (m - 0.14) / 0.86;
    setStick(ux * k, -uy * k);
  };
  useEffect(() => () => setStick(0, 0), []);
  return (
    <div
      className="stick" ref={base} data-testid="stick" aria-label="摇杆：按住推动来行走"
      onPointerDown={(e) => { e.preventDefault(); id.current = e.pointerId; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 无妨 */ } base.current?.classList.add('is-on'); set(e); }}
      onPointerMove={(e) => { if (id.current === e.pointerId) set(e); }}
      onPointerUp={(e) => { if (id.current === e.pointerId) { id.current = null; set(null); } }}
      onPointerCancel={() => { id.current = null; set(null); }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <b ref={knob} />
    </div>
  );
}

/** 「疾」（触屏）：摇杆旁一枚小键，点一下一直跑，再点一下放开；跑着的时候亮（跟着世界报来的 run 走）。环下一行小字写着它是做什么的 */
function RunKey() {
  const run = useStore(ui, (s) => s.run);
  return (
    <button className={`run-key${run ? ' is-on' : ''}`} onClick={() => setRun(!getKs()?.runLock)} aria-pressed={run} aria-label={run ? '在跑，点一下放慢' : '跑：点一下跑起来'} data-testid="run-key">
      <span>疾</span>
      <small aria-hidden>{run ? '慢下' : '跑'}</small>
    </button>
  );
}

/** 会走了之后，提示一回怎么跑：电脑上是「Shift」，手机上是「疾」那一枚（跑过一回、或过一会儿就收起，以后不再出） */
function RunHint({ touch }: { touch: boolean }) {
  const told = useStore(saved, (s) => s.runTold), walked = useStore(saved, (s) => s.walked);
  const run = useStore(ui, (s) => s.run);
  const [on, setOn] = useState(false), [gone, setGone] = useState(false);
  useEffect(() => {
    if (told || !walked) return;
    const a = setTimeout(() => setOn(true), 1600), b = setTimeout(() => setGone(true), 11000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [told, walked]);
  useEffect(() => { if (on && run) setGone(true); }, [on, run]);
  useEffect(() => {
    if (!gone) return;
    const t = setTimeout(() => patch({ runTold: true }), 1500);
    return () => clearTimeout(t);
  }, [gone]);
  if (told || !walked || !on) return null;
  return (
    <p className={`walk-hint run-hint glass${gone ? ' is-gone' : ''}`} role="note" data-testid="run-hint">
      {touch
        ? <><span><b>「疾」</b>点一下跑起来</span><span><b>再点一下</b>慢下来走</span></>
        : <><span><kbd className="is-wide">Shift</kbd>按住，快步跑</span><span><b>点一下</b>一直跑，再点放开</span></>}
    </p>
  );
}

/** 头一回进来时教怎么走、怎么看：走出几步就收起，以后不再出 */
function WalkHint({ touch }: { touch: boolean }) {
  const walked = useStore(saved, (s) => s.walked);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (walked) return;
    const k = getKs();
    if (!k) return;
    const x0 = k.player.pos.x, z0 = k.player.pos.z;
    let far = 0;
    const t = setInterval(() => {
      far = Math.max(far, Math.hypot(k.player.pos.x - x0, k.player.pos.z - z0));
      if (far > 4) { setGone(true); setTimeout(() => patch({ walked: true }), 1800); clearInterval(t); }
    }, 400);
    return () => clearInterval(t);
  }, [walked]);
  if (walked) return null;
  return (
    <p className={`walk-hint glass${gone ? ' is-gone' : ''}`} role="note">
      {touch
        ? <><span><b>底下的环</b>推着走</span><span><b>拖动</b>转看四周</span><span><b>双指</b>远近</span><span><b>点地面</b>也走过去</span></>
        : <><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>走</span><span><b>拖动</b>转看四周</span><span><b>滚轮</b>远近</span><span><b>点地面</b>也走过去</span></>}
    </p>
  );
}

/** 处名：走到另一处时浮出来——竖写的名字、一句小字——过一会儿自己退下去，把画让出来 */
function PlaceName({ id }: { id: string }) {
  const pl = PLACES.find((p) => p.id === id);
  const brush = useBrush(pl?.name ?? '');
  const [on, setOn] = useState(false);
  useEffect(() => {
    const a = requestAnimationFrame(() => setOn(true)), b = setTimeout(() => setOn(false), 6800);
    return () => { cancelAnimationFrame(a); clearTimeout(b); };
  }, []);
  if (!pl) return null;
  return (
    <header className={`place${on ? ' is-on' : ''}`} aria-live="polite">
      <h2 className={brush ? '' : 'is-kai'}>{pl.name}</h2>
      <p>{pl.note}</p>
    </header>
  );
}

/**
 * 右上的简册：两卷竹简，一枚一页。右边一卷是在园里随手要用的（今日、村图、天时、行囊、衣饰、村人簿、星图），
 * 左边一卷是记下的与设置（观象册、修为、起居注、声与画、关于）。屏窄放不下并排的两卷时，第二卷落到第一卷下面。
 * 村人簿、星图、修为、衣饰那几页的文件还没有时，那一枚不出。
 */
const ROLLS: Array<Array<[Exclude<Sheet, null>, string]>> = [
  [['today', '今日'], ['map', '村图'], ['sky', '天时'], ['bag', '行囊'], ['wardrobe', '衣饰'], ['folk', '村人簿'], ['stars', '星图']],
  [['xiang', '观象册'], ['xiu', '修为'], ['journal', '起居注'], ['sound', '声与画'], ['about', '关于']],
];
const rolls = () => ROLLS.map((r) => r.filter(([id]) => hasSheet(id))).filter((r) => r.length > 0);
function Menu({ onExit }: { onExit: () => void }) {
  // 竹简上的字体晚到时重画（iPhone 的磨砂层里会留空白）
  const gk = useGlyphKey(rolls().flat().map(([, n]) => n).join(''));
  // 只有微信小程序的 web-view 里才有「归」；普通浏览器连 DOM 都不出，也不加载 JSSDK
  const inMini = isInMiniProgram();
  return (
    <>
      <div className="menu-back" onClick={() => toggleMenu(false)} />
      <nav className="menu" aria-label="册" key={gk} style={{ '--nmax': Math.max(...rolls().map((r) => r.length)) } as CSSProperties}>
        {rolls().map((r, i) => (
          <div className="roll" key={i}>
            {r.map(([id, name]) => (
              <button key={id} className="slip" onClick={() => openSheet(id)} data-testid={`key-${id}`}><span>{name}</span></button>
            ))}
          </div>
        ))}
        {inMini && (
          <>
            <div className="exit-sep" aria-hidden />
            <button className="slip slip-exit" onClick={onExit} data-testid="key-exit" aria-label="归：退出，回到「我的」"><span>归</span></button>
          </>
        )}
      </nav>
    </>
  );
}

/**
 * 时辰牌底下一道细线：一天二十四个钟头从左到右，白天那一段是实的墨线、夜里是点线；
 * 一点朱砂（夜里是一圈金，像月）走在线上——此刻走到一天的哪里、离天黑还有多远，一眼看得见。
 */
function DayLine() {
  const h = useStore(ui, (s) => Math.round(s.hour * 20) / 20);
  const season = useStore(saved, (s) => s.season);
  const [rise, set] = SUN[season];
  const night = h < rise - 0.3 || h > set + 0.3;
  const style = { '--rise': rise / 24, '--set': set / 24, '--at': h / 24 } as CSSProperties;
  return <i className={`when-line${night ? ' is-night' : ''}`} style={style} aria-hidden data-testid="day-line" />;
}

export default function Hud() {
  const place = useStore(ui, (s) => s.place);
  const busy = useStore(ui, (s) => s.busy);
  const act = useStore(ui, (s) => s.act);
  const near = useStore(ui, (s) => s.near);
  const arrivedAt = useStore(ui, (s) => s.arrivedAt);
  const sheet = useStore(ui, (s) => s.sheet);
  // 星笺开着（夜里点了天）：触屏上摇杆、「疾」、印先收起来，笺落在下面
  const skyOn = useStore(ui, (s) => !!s.sky);
  const menu = useStore(ui, (s) => s.menu);
  // 「归去」的二次确认：只用 Hud 自己的状态，不进 ui / 存档
  const [exitConfirm, setExitConfirm] = useState(false);
  // 只看时辰（画里的钟点每秒都在走，时辰换了才重画这一角）
  const branch = useStore(ui, (s) => branchOf(s.hour));
  const day = useStore(ui, (s) => s.day);
  // 十二消息卦：按月（默认）显这一月之卦，按时辰显这一时之卦（天时那一页上切换）
  const xx = useStore(ui, (s) => s.xx), month = useStore(ui, (s) => s.month);
  const [touch] = useState(coarse);
  // 小程序里一进页面就预加载 JSSDK：等到点「归去」那一刻才开始下载，弱网下会静默失败
  // （浏览器/独立 H5 直接早退，不发任何请求）
  useEffect(() => {
    if (isInMiniProgram()) void ensureJSSDK();
  }, []);
  useEffect(() => {
    if (!menu) return;
    // 弹层开着时 Esc 只关弹层，别把册页一起收了（ExitConfirm 自己会听同一个键）
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !exitConfirm) toggleMenu(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [menu, exitConfirm]);
  const byMonth = xx === 'month', now = XIAOXI[byMonth ? month : branch], tag = byMonth ? YUE[now.i] : now.branch;
  // 扫叶这样的事，做的时候人照常走动：摇杆得留着
  const free = !!(act && getKs()?.acts[act]?.free);
  const dayName = `第${cn(day + 1)}日`;
  // 时辰、卦名的字体晚到时让它们重画（iPhone 的磨砂层里会留空白）
  const gk = useGlyphKey(`${dayName}${tag}·${now.gua.name}册`);
  const closeExit = () => setExitConfirm(false);
  const confirmExit = () => { setExitConfirm(false); void exitToMiniProgram(); };
  return (
    <div className={`hud${busy ? ' is-busy' : ''}${act ? ' is-act' : ''}${free ? ' is-free' : ''}${sheet ? ' has-sheet' : ''}${touch ? ' is-touch' : ''}${skyOn ? ' has-sky' : ''}`}>
      <Markers touch={touch} />
      <PlaceName key={`${place}:${arrivedAt}`} id={place} />
      <div className="corner">
        <div className="corner-bar">
          {/* 「第几日」单独一格：点它看今天能做什么（「今日」）；时辰与卦那一格看天时 */}
          <button className="when-day" onClick={() => openSheet('today')} aria-label={`${dayName}。今天能做什么`} data-testid="hud-day" key={`d${gk}`}>{dayName}</button>
          <button className="when" onClick={() => openSheet('sky')} aria-label={byMonth ? `${now.month}之卦，${now.gua.name}。看天时` : `${now.branch}时，${now.gua.name}卦。看天时`} data-testid="key-when" data-xx={xx}>
            <span key={`s${gk}`}>{tag}<i>·</i>{now.gua.name}</span>
            <GuaGlyph lines={now.gua.lines} />
            <DayLine />
          </button>
          <button className={`menu-key${menu ? ' is-on' : ''}`} onClick={() => toggleMenu()} aria-expanded={menu} aria-label={`册：${rolls().flat().map(([, n]) => n).join('、')}`} data-testid="key-menu">册</button>
        </div>
        {menu && <Menu onExit={() => setExitConfirm(true)} />}
      </div>
      <footer className="dock">
        <WalkHint touch={touch} />
        <RunHint touch={touch} />
      </footer>
      {/* 摇杆本体在屏幕底下居中，「疾」挂在它右上跟着走；两者的相对位置交给 .touch-controls 摆，免得窄屏把它们拆开 */}
      {touch && (
        <div className="touch-controls">
          <Stick />
          <RunKey />
        </div>
      )}
      {touch && near && (
        <button key={near.id} className="act-key glass" onClick={() => doAct()} data-testid="act-key" aria-label={near.label}>
          <span>{near.label}</span>
        </button>
      )}
      <ExitConfirm open={exitConfirm} onCancel={closeExit} onConfirm={confirmExit} />
    </div>
  );
}
