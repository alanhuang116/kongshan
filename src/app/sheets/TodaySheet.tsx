import { FAVORS } from '../../data/favors';
import { FOLK } from '../../data/folk';
import type { Act } from '../../world/acts/types';
import { placeAt } from '../../world/walk';
import { branchOf, cn } from '../calendar';
import { getKs, goDo, openSheet, placeName, SUN } from '../ks';
import { saved, ui, useStore } from '../store';
import { XIAOXI } from '../texts';
import Sheet from './Sheet';

/**
 * 「今日」：今天能做什么。
 *   此刻宜 —— 按此刻的时辰、季节、天气挑几件合时的事（那件事此刻做不了的不列），每件一句话说它是什么、在哪里，点「去」就走过去做起来；
 *   田里   —— 此刻田里、场上能做的活（翻地、下种、浇水、打场、推磨……）；
 *   托事   —— 村里人托的、还没办完的事（谁托的、怎么算办成）；
 *   慢慢来 —— 观象册、星图记到了几成。
 * 话都是本应用自撰的。底下一行可以再看一遍「初到」。
 */

/** 每件事一句话：它是什么（地方另外写） */
const LINES: Record<string, string> = {
  couplet: '门上有联，出门前读一遍', book: '案上摊着书，翻几页', qin: '对着院子抚一曲', tea: '生火煮一壶茶', wine: '自斟一杯，看天色向晚',
  couch: '榻上歪一会儿', scroll: '看墙上那幅先天图', mums: '给院里的菊浇水', broom: '院中落叶，扫一扫', cart: '去看看草棚下的小车', roadTea: '路边茶亭，讨碗茶喝',
  guan: '亭上坐看云起', nap: '亭上打个盹', bagua: '亭中八卦盘，转一转', dipper: '夜里天晴，认认北斗', stars: '仰看星斗，点一颗问名', lantern: '天暗了，去掌灯',
  chime: '听听檐下的风铃', kite: '起风了，放纸鸢', swing: '荡一回秋千', fishing: '溪边垂钓', skip: '水边打几个水漂', boat: '摇橹出去，水上转一圈',
  pitchpot: '投壶，拉开松手，看中不中', snowman: '落雪了，堆个雪人', hens: '撒一把谷喂鸡', eggs: '鸡窝里捡蛋', fishFeed: '池边喂鱼', dog: '摸摸门口的狗',
  cat: '逗逗猫', ducks: '赶鸭子回栏', ants: '蹲下看蚂蚁搬家', oxHay: '给牛添一把草', henCatch: '寻回走散的母鸡',
};
/** 田里、场上的活：一句话说它是什么 */
const FARM: Record<string, string> = {
  翻地: '翻地，翻好才能下种', 下种: '地已翻好，去下种', 浇水: '挑水浇地', 锄草: '锄去苗间的草', 挑麦: '把麦捆挑到场上', 取回: '挑回落在路上的担子',
  挑起: '放下的担子，再挑起来', 帮割: '去麦田帮人割麦', 打水: '去井边、溪边打水，好浇地', 摘桃: '桃熟了，摘几个', 采桑: '到桑树下采桑叶', 打场: '在场上抡连枷打麦',
  扬场: '趁风扬场，扬去麦糠', 推磨: '推磨，磨麦成面', 舂米: '到水碓，舂谷成米',
};
/** 一天里的几段：每段先提哪几件 */
const BANDS: Array<{ name: string; to: number; ids: string[] }> = [
  { name: '清晨', to: 7.5, ids: ['couplet', 'broom', 'hens', 'eggs', 'mums', 'tea', 'qin', 'dog'] },
  { name: '上午', to: 11.5, ids: ['book', 'mums', 'kite', 'fishing', 'pitchpot', 'swing', 'cart', 'guan', 'fishFeed', 'snowman'] },
  { name: '晌午', to: 14, ids: ['nap', 'tea', 'roadTea', 'couch', 'ants', 'fishFeed', 'chime', 'snowman'] },
  { name: '午后', to: 17, ids: ['qin', 'boat', 'skip', 'fishing', 'pitchpot', 'ducks', 'oxHay', 'kite', 'swing', 'snowman'] },
  { name: '傍晚', to: 19.5, ids: ['wine', 'lantern', 'dog', 'cat', 'hens', 'mums', 'chime', 'qin'] },
  { name: '夜里', to: 99, ids: ['stars', 'dipper', 'lantern', 'wine', 'scroll', 'bagua', 'book', 'couch'] },
];
/** 下雨、下雪时先提屋里、檐下的事 */
const WET = ['tea', 'qin', 'book', 'scroll', 'wine', 'couch', 'chime', 'bagua'];
const OUT = new Set(['kite', 'swing', 'boat', 'skip', 'pitchpot', 'fishing', 'cart', 'ants', 'ducks', 'guan', 'nap', 'stars', 'dipper', 'mums', 'broom']);
const SEASON: Record<string, string> = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };

const on = (a: Act) => { const f = (a as Act & { on?(): boolean }).on; try { return f ? !!f.call(a) : true; } catch { return false; } };
const where = (a: Act) => placeName(placeAt(a.spot.x, a.spot.z).id);
const npc = (id: string) => FOLK.find((f) => f.id === id)?.name ?? '';
const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, id: string) => npc(id) || '村里人');

interface Item { id: string; name: string; line: string; at: string; d: number }

function plan(): { band: string; now: Item[]; farm: Item[] } {
  const k = getKs();
  if (!k) return { band: '', now: [], farm: [] };
  const h = k.atmos.hour, s = k.season, rain = k.atmos.w.rain > 0.45, snow = k.atmos.w.snow > 0.45;
  const [rise] = SUN[s];
  // 天亮之前也算「夜里」
  const hh = h < rise - 0.6 ? h + 24 : h;
  const band = BANDS.find((b) => hh < b.to) ?? BANDS[BANDS.length - 1];
  const p = k.player.pos, dist = (a: Act) => Math.hypot(a.spot.x - p.x, a.spot.z - p.z);
  const order = rain || snow ? [...(snow ? ['snowman'] : []), ...WET, ...band.ids] : band.ids;
  const seen = new Set<string>(), now: Item[] = [];
  for (const id of order) {
    if (seen.has(id) || now.length >= 6) continue;
    seen.add(id);
    const a = k.acts[id];
    if (!a || !LINES[id] || ((rain || snow) && OUT.has(id) && id !== 'snowman') || !on(a)) continue;
    now.push({ id, name: a.name, line: LINES[id], at: where(a), d: dist(a) });
  }
  // 田里：同名的活（几块地都能浇水）只列最近的那一处
  const farm = new Map<string, Item>();
  for (const a of Object.values(k.acts)) {
    if (!a.id.startsWith('farm:') || !FARM[a.name] || !on(a)) continue;
    const it = { id: a.id, name: a.name, line: FARM[a.name], at: where(a), d: dist(a) };
    const was = farm.get(a.name);
    if (!was || it.d < was.d) farm.set(a.name, it);
  }
  return { band: band.name, now, farm: [...farm.values()].sort((x, y) => x.d - y.d).slice(0, 6) };
}

function favors(): Array<{ id: string; name: string; line: string; who: string }> {
  const f = (saved.get().world.folk as { f?: Record<string, { s?: string }> } | undefined)?.f ?? {};
  return FAVORS.filter((d) => f[d.id]?.s === 'on' || f[d.id]?.s === 'half').map((d) => ({
    id: d.id, name: fill(d.name), who: npc(d.from), line: fill(f[d.id]?.s === 'half' && d.note.half ? d.note.half : d.note.on),
  }));
}

/** 远近：不报米数，只说个大概 */
const howFar = (d: number) => (d < 6 ? '就在跟前' : d < 25 ? '几步路' : d < 70 ? '走片刻便到' : '要走上一程');
function Row({ it, here }: { it: Item; here: boolean }) {
  return (
    <li className="today-row">
      <div className="today-what">
        <b>{it.name}</b>
        <span className="today-line">{it.line}</span>
        <small>{it.at ? `在${it.at}，` : ''}{howFar(it.d)}</small>
      </div>
      <button className="key" onClick={() => void goDo(it.id)} disabled={here} data-testid={`today-go-${it.id}`} aria-label={`去${it.name}`}>{here ? '在做' : '去'}</button>
    </li>
  );
}

export default function TodaySheet() {
  // 时辰换了重排（画里的钟点每秒都在走）
  const branch = useStore(ui, (s) => branchOf(s.hour));
  const day = useStore(ui, (s) => s.day);
  const act = useStore(ui, (s) => s.act);
  const found = useStore(saved, (s) => s.found.length);
  const stars = useStore(saved, (s) => { const v = (s.world.stars as { seen?: unknown[] } | undefined)?.seen; return Array.isArray(v) ? v.length : 0; });
  useStore(saved, (s) => s.world.folk);
  const k = getKs();
  const { band, now, farm } = plan();
  const fav = favors();
  const season = k ? SEASON[k.season] : '';
  return (
    <Sheet title="今日" sub={`第${cn(day + 1)}日 · ${season}${band ? ` · ${band}` : ''} · ${XIAOXI[branch].branch}时`}>
      <div className="today" data-testid="today">
        <section className="today-sec">
          <h4>此刻宜</h4>
          {now.length ? <ul>{now.map((it) => <Row key={it.id} it={it} here={act === it.id} />)}</ul> : <p className="today-none">眼下没有当令的事。信步走走，见有题名之处，近前便能做。</p>}
        </section>
        {farm.length > 0 && (
          <section className="today-sec">
            <h4>田里</h4>
            <ul>{farm.map((it) => <Row key={it.id} it={it} here={act === it.id} />)}</ul>
          </section>
        )}
        <section className="today-sec">
          <h4>托事</h4>
          {fav.length ? (
            <ul>
              {fav.map((f) => (
                <li className="today-row" key={f.id}>
                  <div className="today-what"><b>{f.name}</b><span className="today-line">{f.line}</span><small>{f.who}托的</small></div>
                </li>
              ))}
            </ul>
          ) : <p className="today-none">眼下无人相托。常与村里人说说话，熟了，自有小事相烦。</p>}
          <p className="today-more"><button className="link" onClick={() => openSheet('folk')} data-testid="today-folk">村人簿：谁在何处、与谁相熟</button></p>
        </section>
        <section className="today-sec">
          <h4>慢慢来</h4>
          <ul className="today-grow">
            <li><button className="link" onClick={() => openSheet('xiang')} data-testid="today-xiang">观象册</button><span>{found ? `已观${cn(found)}象` : '尚未观象'}。做事看景时，遇上合卦的情形，便记下一象。</span></li>
            <li><button className="link" onClick={() => openSheet('stars')}>星图</button><span>{stars ? `认得${cn(stars)}个星官` : '尚未认得星官'}。晴夜抬头，点天上一处便知。</span></li>
          </ul>
        </section>
        <p className="today-foot"><button className="link" onClick={() => { openSheet(null); window.dispatchEvent(new Event('ks:guide')); }} data-testid="today-guide">重看「初到」：如何行走、做事</button></p>
      </div>
    </Sheet>
  );
}
