import { getKs, setLevel, setMaster, setMuted } from '../ks';
import { detectQuality } from '../../world/core/World';
import { useEffect, useState } from 'react';
import { channels, defaultLevel, PRESETS, presetOf, setLevel as fadeLevel, type Preset } from '../sound';
import { patch, saved, ui, useStore } from '../store';
import Sheet from './Sheet';

/**
 * 声与画：最上面一行画质（省电 · 自动 · 清晰）——清晰度当场换，草木与笔触图集要重新铺开（重开一回）才跟着换；
 * 底下一行写着此刻画到几倍、一秒约几帧（有人说卡、说糊，请他把这一行截下来，就知道落在哪一级）；
 * 声音：上头是几套现成的（山居、纯自然、冥想、人间、静），点一下各样的大小一齐换过去；
 * 下面是总的大小与静音，再下面是几样环境声各自的大小（声音那一层有哪几样，这里就列哪几样）。
 * 各样声音平时自己跟着人走到哪、什么时辰、什么天气起落——这里的「四成」是「照原样」，往下是调小，到头是关。
 * 选了哪一套不另记：各样的大小本来就存在本机，正好是哪一套，那一套就亮着；自己再调过，就哪一套都不亮。
 */
const LABEL: Record<string, [string, string]> = {
  wind: ['风', '松、竹、桃林里的风'], water: ['水', '溪声、池上、伊水'], birds: ['禽', '鸟、燕子、秋天的雁'], insects: ['虫', '蝉、蛙、夜里的蟋蟀'],
  weather: ['雨', '雨、檐滴、落雪'], village: ['村', '鸡犬牛羊、锤锯、牧笛'], people: ['人', '书声、说话、孩子笑，平常不出'], qin: ['琴', '偶尔远处几声，调得越轻越稀'],
};
/** 换一套时各样慢慢过去（秒） */
const PRESET_FADE = 2.5;
/** 画质的三档：省电（最低一档）、自动（按这台设备，卡了自己往下让）、清晰（最高一档；手机上到 2.5 倍） */
const QUALITY: Array<['low' | 'auto' | 'high', string, string]> = [
  ['low', '省电', '最省电也最不烫：清晰度、草木、笔触各减一等，手机上一秒三十帧'],
  ['auto', '自动', '先以高画质入园；设备若是吃力，自会调到稳当的一级，下回从那一级起，有余力再往上试'],
  ['high', '清晰', '最清楚的一档，手机上更烫也更费电；若是吃力，同样会自己调低'],
];
/** 此刻画到几倍、一秒约几帧（一秒看一眼） */
function Reading() {
  const [s, set] = useState('');
  useEffect(() => {
    const look = () => { const w = getKs()?.world; if (w) set(`此刻画到 ${Number(w.pixelRatio.toFixed(2))} 倍，一秒约 ${w.fps} 帧`); };
    look();
    const t = setInterval(look, 1000);
    return () => clearInterval(t);
  }, []);
  return s ? <p className="pick-note quality-read" data-testid="quality-read">{s}</p> : null;
}
export default function SoundSheet() {
  const master = useStore(saved, (s) => s.master), muted = useStore(saved, (s) => s.muted), levels = useStore(saved, (s) => s.sound), haptics = useStore(saved, (s) => s.haptics);
  const ready = useStore(ui, (s) => s.sound);
  const list = ready ? channels() : [];
  const cur = presetOf(levels, list);
  const choose = (p: Preset) => {
    const next = { ...levels };
    for (const id of list) next[id] = p.levels[id] ?? defaultLevel(id);
    patch({ sound: next });
    for (const id of list) fadeLevel(id, next[id], PRESET_FADE);
  };
  const canBuzz = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const quality = useStore(saved, (s) => s.quality);
  const qNow = quality === 'low' || quality === 'high' ? quality : 'auto';
  const [reshow, setReshow] = useState(false);
  const pickQuality = (q: 'low' | 'auto' | 'high') => {
    if (q === qNow) return;
    patch({ quality: q });
    // 清晰度当场换（草木与笔触图集要重新铺开才跟着换）
    getKs()?.world.setQuality(detectQuality(q === 'auto' ? null : q));
    setReshow(true);
  };
  return (
    <Sheet title="声与画">
      <div className="pick quality-row">
        <i className="pick-mark">画</i>
        <div className="pick-col">
          <div className="seg" role="radiogroup" aria-label="画质">
            {QUALITY.map(([id, name]) => (
              <button key={id} role="radio" aria-checked={qNow === id} className={qNow === id ? 'is-on' : ''} onClick={() => pickQuality(id)} data-testid={`quality-${id}`}>{name}</button>
            ))}
          </div>
          <p className="pick-note">{QUALITY.find(([id]) => id === qNow)?.[2]}{reshow ? '。清晰度已换好；要连草木与笔触一起换，请' : ''}{reshow && <button className="link quality-reload" onClick={() => location.reload()} data-testid="quality-reload">重新铺开</button>}</p>
          <Reading />
        </div>
      </div>
      {list.length > 0 && (
        <div className="presets-wrap">
          <div className="seg presets" role="radiogroup" aria-label="几套现成的声音">
            {PRESETS.map((p) => (
              <button key={p.id} role="radio" aria-checked={cur?.id === p.id} className={cur?.id === p.id ? 'is-on' : ''} onClick={() => choose(p)} data-testid={`sound-preset-${p.id}`}>{p.name}</button>
            ))}
          </div>
          <p className="preset-note" aria-live="polite">{cur ? cur.note : '眼下是你自己调的。点上面任一套，各样便一齐换过去。'}</p>
        </div>
      )}
      <div className="vol">
        <button className={`opt${muted ? '' : ' is-on'}`} onClick={() => setMuted(!muted)} aria-pressed={!muted} data-testid="sound-mute">{muted ? '静着' : '有声'}</button>
        <input type="range" min={0} max={1} step={0.01} value={master} onChange={(e) => setMaster(Number(e.target.value))} aria-label="总音量" style={{ ['--v' as string]: master }} />
      </div>
      {list.length > 0 && (
        <ul className="layers">
          {list.map((id) => {
            const v = levels[id] ?? defaultLevel(id), [mark, sub] = LABEL[id] ?? [id.slice(0, 1), id], k = Math.round(Math.min(1, v) * 4);
            return (
              <li key={id}>
                <i className="pick-mark">{mark}</i>
                <span className="layer-sub">{sub}</span>
                <div className="steps" role="slider" aria-label={sub} aria-valuemin={0} aria-valuemax={4} aria-valuenow={k}>
                  {[0, 1, 2, 3, 4].map((n) => (
                    <button key={n} className={n > 0 && k >= n ? 'is-on' : n === 0 && k === 0 ? 'is-zero' : ''} onClick={() => setLevel(id, n / 4)} aria-label={n === 0 ? '关' : `${n} 成`} />
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {canBuzz && (
        <div className="pick">
          <i className="pick-mark">触</i>
          <div className="pick-opts"><button className={`opt${haptics ? ' is-on' : ''}`} onClick={() => patch({ haptics: !haptics })} aria-pressed={haptics}>{haptics ? '手上微微一振' : '不振'}</button></div>
        </div>
      )}
      <p className="sheet-note">{ready ? '园中声音都由程序当场算出，没有录音。风水鸟虫与村里的动静，都随你走到何处、是什么时辰与天气，自起自落；这里只调各样的大小。人声最难算得像，平常便不出；想听村塾书声、村人说话，选「人间」，或把「人」调高。' : '声音尚未备好，画照常能看。'}</p>
    </Sheet>
  );
}
