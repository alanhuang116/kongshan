// 能边走边做的几样事（扫院、纸鸢、赶鸭、抱鸡、堆雪人、点灯、骑牛骑驴……）：各种手机尺寸上，摇杆与「疾」点得着，
// 也没有给提示、面板、大键、「罢」压着；面板里只有几枚键的（堆雪人、放纸鸢收线）不出大板，人站的地方露着。
//用法：node tests/play/freeacts.mjs [尺寸,…]（网址默认 http://localhost:3801/，或 KS_URL=…）
import { launch, open, fakeAct, realAct } from './uikit.mjs';
import { Report } from './lib.mjs';

const R = new Report('边走边做的事：摇杆与「疾」');
const sizes = (process.argv[2] ?? 'iphone,se,android,landscape,androidLand').split(',');
const b = await launch();
for (const size of sizes) {
  const { page, ctx } = await open(b, '?auto&s=yard&t=10&season=autumn&w=clear&flow=0', size, { wait: 1200 });
  const ids = await page.evaluate(() => Object.values(window.__ks.acts).filter((a) => a.free).map((a) => a.id));
  const bad = [], done = [];
  for (const id of ids) {
    const r = await page.evaluate(async (id) => {
      const k = window.__ks, sleep = (ms) => new Promise((f) => setTimeout(f, ms));
      if (k.act) k.exitAct();
      await sleep(300);
      try { k.enterAct(id, true); } catch (e) { return { skip: String(e).slice(0, 80) }; }
      await sleep(1500);
      if (k.act?.id !== id) return { skip: '这时做不成' };
      const box = (s) => { const el = document.querySelector(s); if (!el || getComputedStyle(el).opacity === '0') return null; const q = el.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; };
      const why = [];
      for (const s of ['.stick', '.run-key']) {
        const q = box(s), el = document.querySelector(s);
        if (!q) { why.push(`${s} 没出来`); continue; }
        for (const [fx, fy] of [[0.5, 0.5], [0.5, 0.15], [0.15, 0.5], [0.85, 0.5]]) { const t = document.elementFromPoint(q[0] + (q[2] - q[0]) * fx, q[1] + (q[3] - q[1]) * fy); if (!(t && el.contains(t))) { why.push(`${s} 点不着（${t?.className?.baseVal ?? t?.className ?? t?.tagName}）`); break; } }
        for (const o of ['.act-foot', '.panel', '.hold-base', '.act-done']) { const c = box(o); if (c && c[0] < q[2] - 2 && c[2] > q[0] + 2 && c[1] < q[3] - 2 && c[3] > q[1] + 2) why.push(`${o} 压着 ${s}`); }
      }
      k.exitAct();
      return { why };
    }, id);
    if (r.skip) continue;
    done.push(id);
    if (r.why.length) bad.push(`${id}：${r.why.join('、')}`);
  }
  R.ok(`${size}：${done.length} 样（${done.join(' ')}）`, bad.length === 0 && done.length >= 5, bad.join('；'));
  // 面板里只有几枚键：窄窄一块，不挡着当中的人；几样东西谁也不压着谁
  const KEYS = {
    堆雪人: ['snowman', { title: '堆雪人', steps: ['滚底座', '滚身子', '捏头', '收拾'], step: 0, hint: '推着雪球走，越滚越大', choices: [{ id: 'stand', label: '立住', main: true, off: true, sub: '还小' }, { id: 'done', label: '罢' }] }],
    雪人收拾: ['snowman', { title: '堆雪人', steps: ['滚底座', '滚身子', '捏头', '收拾'], step: 3, choices: [{ id: 'twigs', label: '插两根树枝' }, { id: 'eyes', label: '点两点炭' }, { id: 'hat', label: '戴斗笠' }, { id: 'done', label: '好了', main: true }] }],
    纸鸢收线: ['kite', { title: '放纸鸢', hint: '拽得太紧，快放线！（约六十米高）', meter: { v: 0.6, lo: 0.36, hi: 0.78, label: '劲' }, hold: { id: 'let', label: '放', v: 0.4 }, choices: [{ id: 'reel', label: '收线' }, { id: 'done', label: '罢' }] }],
  };
  const wrong = [];
  for (const [name, [act, st]] of Object.entries(KEYS)) {
    await fakeAct(page, st, act); await page.waitForTimeout(1200);
    const why = await page.evaluate(() => {
      const box = (s) => { const el = document.querySelector(s); if (!el) return null; const q = el.getBoundingClientRect(); return q.width < 2 ? null : [q.left, q.top, q.right, q.bottom]; };
      const B = ['.act .panel', '.act-foot', '.hold-base', '.act-done', '.stick', '.run-key', '.act-steps', '.act-head h3'].map((s) => [s, box(s)]).filter((x) => x[1]), out = [];
      for (let i = 0; i < B.length; i++) { const [s, a] = B[i]; if (a[0] < -1 || a[1] < -1 || a[2] > innerWidth + 1 || a[3] > innerHeight + 1) out.push(s + ' 出界'); for (let j = i + 1; j < B.length; j++) { const [u, c] = B[j]; if (Math.min(a[2], c[2]) - Math.max(a[0], c[0]) > 2 && Math.min(a[3], c[3]) - Math.max(a[1], c[1]) > 2) out.push(s + ' 压着 ' + u); } }
      const p = box('.act .panel');
      if (!p) return ['没有面板'];
      const part = ((p[2] - p[0]) * (p[3] - p[1])) / (innerWidth * innerHeight), cx = innerWidth * 0.47, cy = innerHeight * 0.42;
      if (part > 0.17) out.push('面板占了 ' + Math.round(part * 100) + '%');
      if (p[0] < cx && p[2] > cx && p[1] < cy && p[3] > cy) out.push('面板挡着当中');
      return out;
    });
    if (why.length) wrong.push(name + '：' + why.join('、'));
  }
  await realAct(page);
  R.ok(size + '：面板里只有几枚键时不出大板，不挡着人', wrong.length === 0, wrong.join('；'));
  await ctx.close();
}
process.exitCode = R.done();
await b.close();
