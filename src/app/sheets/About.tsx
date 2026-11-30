import { openSheet } from '../ks';
import { WORDS } from '../texts';
import Sheet from './Sheet';

/**
 * 关于：这里是什么（WORDS.about）；另起一节、分得清清楚楚地说哪些是古人的原话、哪些是本应用自己的话（WORDS.honest）；
 * 再是怎么做出来的与用到的东西。文字在 src/data/talk.ts。
 */
export default function About() {
  return (
    <Sheet title="关于" wide>
      <article className="about">
        <section>
          <h4><i>壹</i>{WORDS.title}</h4>
          <p className="lead">{WORDS.subtitle}</p>
          {WORDS.about.map((p, i) => <p key={i}>{p}</p>)}
          <p className="about-guide">
            <button className="link" onClick={() => { openSheet(null); window.dispatchEvent(new Event('ks:guide')); }} data-testid="about-guide">如何游园：重看「初到」</button>
            <button className="link" onClick={() => openSheet('today')} data-testid="about-today">有何事可做：翻「今日」</button>
          </p>
        </section>
        <section className="about-honest">
          <h4><i>贰</i>哪些是古人的话</h4>
          {WORDS.honest.map((p, i) => <p key={i}>{p}</p>)}
        </section>
        <section>
          <h4><i>叁</i>画与声从何来</h4>
          <p>园中山石花木、屋舍人物，由程序逐笔画成；溪声鸟语、鸡犬书声，由程序当场算出。照片、现成的模型与贴图、录音，一概未用。</p>
          <p>画法取浅绛与小青绿山水：近处淡彩，远处水墨，天与水留白。</p>
        </section>
        <section>
          <h4><i>肆</i>只在这台设备上</h4>
          <p>无须账号，所记也不上传。起居注、观象册、写过的字、行囊与田里的收成、与村里人的情分，还有天时与声音的调法，都只存在这台设备的浏览器里。</p>
          <p>「同游」开着时，同在园里的人互相看得见。传出去的只有：你在哪里、朝哪边、在做什么；雅号、男女与一身衣饰；作揖与几句现成的问候；修为和各样玩法最好的成绩；一起比试时的招式；你留下的灯。最早来的那一位，另报所在的时区与园中天气，好让众人同看一片天。这些经一台中转传给园中的人，中转不存盘，也无须账号；只有你留的灯，至多在内存里记三日，路过的人都看得见。不愿被人看见，点开「同游」，选「独游」。</p>
        </section>
        <section>
          <h4><i>伍</i>用到的</h4>
          <p>字：马善政毛笔楷书、霞鹜文楷、思源宋体。画：three.js。历：lunar-javascript（农历与节气）。界面：React。</p>
          <p>星：星表用依巴谷星表（ESA 1997，经 CDS）；星官连线与星名据 Stellarium 天空文化「chinese」（CC BY-SA）；三垣二十八宿的分属参考中文维基百科（CC BY-SA）。据此整理的星官表（源码里的 src/data/xingguan.ts）按 CC BY-SA 4.0 发布。</p>
        </section>
      </article>
    </Sheet>
  );
}
