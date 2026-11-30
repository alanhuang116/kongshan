import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LAT, D2R } from '../../world/env/stars/astro';
import { cnNum, loadSky, mansionOf, xiangOf } from '../../world/env/stars/catalog';
import { NOTES, PLANET_NOTE, QUOTES, REGION_NOTE } from '../../data/starlore';
import { StarChart, type ChartState, type Sel, type SkyNow, type V3 } from '../starchart';
import { getKs } from '../ks';
import { ui, useStore } from '../store';
import { useNoGesture } from '../touch';
import Sheet from './Sheet';
import '../styles/stars.css';

/**
 * 星图：册子里的一页，铺得比别的页大。按画里此刻的天，画一幅盖天式的圆图——北极在中，三道圆是内规（终夜不落的那一圈）、赤道、
 * 外规（洛阳看得见的最南），一道朱线是黄道，二十八宿按距星分作二十八条界线，银河一抹淡墨；此刻地平以上的清楚，以下的淡下去。
 * 面朝南仰看：中天（正南）在下，东在左、西在右。翻开先是此刻地平以上的天，铺满台子；「全图」看整张。
 *
 * 图画在画布上，能放大、挪、转（画法与手势都在 ../starchart.ts，取景的算法在 ../starview.ts）：字总是读得清的大小，越放大名字越多。
 * 点一颗星、一个名字、一段连线，出它的名、属哪一垣哪一宿、一两句古书里的话；「凑近看」推到那个星官跟前。
 *
 * 各种屏：竖着的（手机、竖着的平板）图占满，话收在底下一张小卡里，没点星时只有一行；横着的（电脑、横着的手机与平板）左边是图，右边一栏是话。
 * 数据从哪来：
 *   getKs().atmos.sky.chart() —— 此刻的天：M（J2000 赤道 → 世界的矩阵，按行存的 9 个数）、日月五星的方向（都换回 J2000）。
 *   world/env/stars/catalog.ts 的 loadSky() —— 星表、星官、星名、距星；mansionOf() 一个方向在哪一宿。
 *   data/starlore.ts —— 古书里的话（QUOTES）与本应用自己写的白话（NOTES、REGION_NOTE、PLANET_NOTE）。
 * 世界还没建好（或在测试里）时按「春夜九点」画。
 */
const appT = (m: ArrayLike<number>, v: ArrayLike<number>): V3 => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];

/** 此刻的天（世界没建好时给一个春夜） */
function now(): SkyNow {
  const sky = getKs()?.atmos.sky, c = sky?.chart();
  if (sky?.now && c) {
    const M = Array.from(sky.now.M), toJ2000 = (w: ArrayLike<number>) => appT(M, w);
    return { M, sun: toJ2000(c.sunW), moon: toJ2000(c.moonW), planets: c.planets.map((p) => ({ name: p.name, alias: p.alias, id: p.id, dir: p.dir, mag: p.mag })) };
  }
  // 春分前后、晚上九点：恒星时约十点
  const lst = 10 * 15 * D2R, lat = LAT * D2R, cL = Math.cos(lst), sL = Math.sin(lst), cP = Math.cos(lat), sP = Math.sin(lat);
  return { M: [-sL, cL, 0, cP * cL, cP * sL, sP, sP * cL, sP * sL, -cP], sun: [1, 0, 0], moon: [0, 1, 0], planets: [] };
}

/** 有鼠标的（滚轮、Shift），没有的（两指） */
const hasKeyboard = () => typeof matchMedia !== 'undefined' && matchMedia('(hover: hover) and (pointer: fine)').matches;

interface Info { title: string; line: string; quote?: { text: string; source: string; gloss?: string }; note?: string; /** 是哪个星官（行星没有） */ ast?: number }
function infoOf(sel: Sel | null, sk: SkyNow): Info | null {
  if (!sel) return null;
  const sky = loadSky();
  if (sel.kind === 'planet') {
    const p = sk.planets[sel.i], pn = p && PLANET_NOTE[p.id];
    return p ? { title: p.name, line: `${p.alias}　在${mansionOf(p.dir)}`, quote: pn?.quote, note: pn?.note } : null;
  }
  const a = sky.asterisms[sel.i], x = xiangOf(a.region), rn = sky.regions[a.region], star = sel.star != null ? sky.starName(sel.star) : null;
  return {
    title: a.name, ast: a.i,
    line: `${star && star !== a.name ? star + '　' : ''}${a.region < 3 ? rn : a.name === rn ? x?.name ?? '' : `${rn}　${x?.name ?? ''}`}`,
    quote: QUOTES[a.name]?.[0], note: (star && NOTES[star]) || NOTES[a.name] || (a.region < 3 && a.name.includes('垣') ? REGION_NOTE[rn] : undefined),
  };
}

export default function StarSheet() {
  const hour = useStore(ui, (s) => s.hour);
  const [sel, setSel] = useState<Sel | null>(null);
  const [legend, setLegend] = useState(false);
  const [st, setSt] = useState<ChartState>({ mode: 'now', in: true, out: true });
  const [kb] = useState(hasKeyboard);
  const stage = useRef<HTMLDivElement>(null), side = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), chart = useRef<StarChart | null>(null);
  /** 重新量一回四边让出多少、键与小卡在哪（下面的 fit） */
  const refit = useRef(() => { /* 还没排好 */ });
  useNoGesture(canvas);
  // 此刻的天：钟点变了就重取（一秒一次足够）
  const sk = useMemo(() => now(), [Math.round(hour * 60)]);
  // 观星录：观星时认得的星官（k.mem 'stars'），图上也写出名字来
  const seen = useMemo(() => { const b = getKs()?.mem.get<{ seen?: string[] }>('stars', {}); return new Set(Array.isArray(b?.seen) ? b.seen : []); }, [sk]);
  const total = useMemo(() => loadSky().asterisms.length, []);

  useEffect(() => {
    const c = new StarChart(canvas.current!, { pick: (s) => { setSel(s); setLegend(false); }, state: setSt });
    chart.current = c;
    // 键与小卡在图建好之前就量过一回，那时还没处告诉它
    refit.current();
    return () => { c.dispose(); chart.current = null; };
  }, []);
  useEffect(() => { chart.current?.setSky(sk, seen); }, [sk, seen]);
  // 图几乎占满了屏，后面的画不必画得那么勤：省下来给图，放大、拖动跟手
  useEffect(() => {
    const w = getKs()?.world;
    if (!w || w.fpsCap > 0) return;
    w.fpsCap = matchMedia('(pointer: coarse)').matches ? 15 : 30;
    const set = w.fpsCap;
    return () => { if (w.fpsCap === set) w.fpsCap = 0; };
  }, []);

  /** 底下的小卡（竖屏）盖住了图的多高；横屏时话在旁边，不盖 */
  const cover = () => {
    const a = stage.current?.getBoundingClientRect(), b = side.current?.getBoundingClientRect();
    return a && b && b.top < a.bottom - 1 && b.left < a.right - 1 && b.right > a.left + 1 ? Math.max(0, a.bottom - b.top) : 0;
  };
  // 四边让出多少：竖屏上头是「此刻 · 全图」，底下按收起来的小卡算（点开了不重铺，免得图跳）；横屏四角是空的，让出字的地方就够
  useLayoutEffect(() => {
    const el = stage.current, sd = side.current;
    if (!el || !sd) return;
    const fit = () => {
      const c = cover(), small = Math.min(el.clientWidth, el.clientHeight) < 560;
      el.style.setProperty('--cover', `${Math.round(c)}px`);
      // 键与小卡盖着的地方不写名字
      const b = el.getBoundingClientRect();
      chart.current?.setBlocks([el.querySelector('.starmap-views'), el.querySelector('.starmap-zoom'), c > 0 ? sd : null].flatMap((x) => { const r = x?.getBoundingClientRect(); return r ? [[r.left - b.left, r.top - b.top, r.right - b.left, r.bottom - b.top] as [number, number, number, number]] : []; }));
      if (c > 0) { if (!sel && !legend) chart.current?.setPad({ t: 60, r: 16, b: c + 24, l: 16 }); } else {
        const p = small ? 26 : 34, notch = Math.max(0, (el.querySelector<HTMLElement>('.starmap-views')?.offsetLeft ?? 0) - 12);
        chart.current?.setPad({ t: p, r: p, b: p, l: p + notch });
      }
    };
    refit.current = fit;
    const ro = new ResizeObserver(fit);
    ro.observe(el); ro.observe(sd); fit();
    return () => ro.disconnect();
  }, [sel, legend]);
  useEffect(() => { chart.current?.select(sel, cover()); }, [sel]);

  // ＋ － 0 与方向键：册子开着时都归星图
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
      if (chart.current?.key(e.key)) e.preventDefault();
    };
    // 册页开着时，ks.ts 在捕获阶段把 Esc 以外的键都拦下（免得人走起来）：要接到就得也挂在捕获阶段
    window.addEventListener('keydown', f, true);
    return () => window.removeEventListener('keydown', f, true);
  }, []);

  const info = infoOf(sel, sk), midXiu = mansionOf(appT(sk.M, [0, 0, 1]));
  const how = kb ? '滚轮放大，拖动看别处；点一颗星，便见其名' : '双指放大，拖动看别处，点星见名';
  const guide = (
    <>
      <p className="sheet-note">北极居中，东在左、西在右：面朝南，把图举过头顶，便与天上对得上。一圈虚点是此刻的地平，圈里清楚的在天上，圈外淡去的还没升起，或已落下；小十字是天顶。</p>
      <p className="sheet-note">三道圆：内规在里，圈中的星在洛阳终夜不落；赤道居中；外规在外。朱线是黄道，日月五星都循着它走。细的放射线是二十八宿的界，从各宿距星划开。</p>
      <p className="sheet-note">{kb ? '越放大，星与名字越多。双击、＋ － 也能放大缩小，按住 Shift 拖动能转，0 回到此刻。' : '越放大，星与名字越多。双击也能放大，两指一拧，图便跟着转。'}</p>
      {seen.size > 0 && <p className="sheet-note">观星时已认得{cnNum(seen.size)}个星官（三垣二十八宿共{cnNum(total)}个），图上都写着名字。</p>}
      <p className="sheet-note">星表：依巴谷星表（ESA 1997），画到{cnNum(6)}等星；星官连线与星名据 Stellarium 天空文化「chinese」（CC BY-SA），三垣二十八宿的分属以丹元子《步天歌》为准，据中文维基百科整理（CC BY-SA）。古书里的话出处见「关于」。</p>
    </>
  );

  return (
    <Sheet title="星图" sub={`此刻${midXiu}中天`} cls="sheet-stars">
      <div className="starmap-stage" ref={stage} data-testid="starmap-stage">
        <canvas ref={canvas} className="starmap" role="img" aria-label="盖天式星图：北极在中，中天在下，东在左" data-testid="starmap" />
        <div className="seg starmap-views" role="group" aria-label="看哪一片">
          <button className={st.mode === 'now' ? 'is-on' : ''} aria-pressed={st.mode === 'now'} onClick={() => chart.current?.go('now')} data-testid="starmap-now">此刻</button>
          <button className={st.mode === 'all' ? 'is-on' : ''} aria-pressed={st.mode === 'all'} onClick={() => chart.current?.go('all')} data-testid="starmap-all">全图</button>
        </div>
        {/* 小卡长高时这两枚往上让：让到了再量一回，名字才不写到它们底下 */}
        <div className="starmap-zoom" role="group" aria-label="放大缩小" onTransitionEnd={(e) => { if (e.propertyName === 'bottom') refit.current(); }}>
          <button onClick={() => chart.current?.step(1.8)} disabled={!st.in} aria-label="放大" data-testid="starmap-in"><i aria-hidden /></button>
          <button className="is-out" onClick={() => chart.current?.step(1 / 1.8)} disabled={!st.out} aria-label="缩小" data-testid="starmap-out"><i aria-hidden /></button>
        </div>
      </div>
      <div className={`starmap-side${info || legend ? ' is-open' : ''}`} ref={side} data-testid="starmap-side">
        {info ? (
          <div className="starmap-info" data-testid="starmap-info" key={`${sel?.kind}-${sel?.i}`}>
            <p className="sm-title"><b>{info.title}</b><span>{info.line}</span></p>
            {info.quote && <p className="sheet-note sheet-quote">{info.quote.text}<small>——{info.quote.source}</small></p>}
            {info.quote?.gloss && <p className="sheet-note">{info.quote.gloss}</p>}
            {info.note && <p className="sheet-note">{info.note}</p>}
            <p className="sm-acts">
              {info.ast != null && <button className="opt" onClick={() => chart.current?.near(info.ast!, cover())} data-testid="starmap-near">凑近看</button>}
              <button className="opt" onClick={() => setSel(null)} data-testid="starmap-clear">收起</button>
            </p>
          </div>
        ) : (
          <div className="starmap-guide">
            <p className="sm-how"><span>{how}</span><button className="link sm-legend-key" onClick={() => setLegend(!legend)} aria-expanded={legend} data-testid="starmap-legend">{legend ? '收起' : '图例'}</button></p>
            <div className="sm-legend">{guide}</div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
