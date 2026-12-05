// 每一样事在手机上都退得出来：出了面板的，右上角都有一枚收起的（「毕」，或那件事自己那一个字的签），看得见、点得中、不压着面板；
// 观象卡（xiang:*）点了它就收起、那一卦记进观象册。
// 起因：iPhone 14 的微信里，观象卡底下那枚「记下」有时画不出来，又没有别处能退，人就困在卡上（2026-12-05）。
// 用法：node tests/play/exits.mjs [尺寸,…]（默认 wechat、landscape；网址默认 http://localhost:3801/，或 KS_URL=…）
import { launch, open } from './uikit.mjs';
import { Report } from './lib.mjs';

const R = new Report('手机上每一样事都退得出来');
const sizes = (process.argv[2] ?? 'wechat,landscape').split(',');
const b = await launch();
// 微信小程序里 iPhone 14 看得见的那一块（上头是微信自己的标题栏）
const SIZE = { wechat: { w: 390, h: 764, mobile: true, dpr: 3 } };
for (const size of sizes) {
  const { page, ctx, logs } = await open(b, '?auto&s=yard&t=10&season=autumn&w=clear&flow=0', SIZE[size] ?? size, { wait: 1200 });
  const ids = await page.evaluate(() => Object.keys(window.__ks.acts));
  const bad = [], xiang = [];
  let panels = 0;
  for (const id of ids) {
    const r = await page.evaluate(async (id) => {
      const k = window.__ks, sleep = (ms) => new Promise((f) => setTimeout(f, ms));
      if (k.act) k.exitAct();
      await sleep(150);
      try { k.enterAct(id, true); } catch (e) { return { skip: String(e).slice(0, 60) }; }
      // 观象：站定两秒多才显出卦来
      await sleep(id.startsWith('xiang:') ? 3300 : 1300);
      if (k.act?.id !== id) return { skip: '这时做不成' };
      const panel = document.querySelector('.act .panel');
      if (!panel) return { panel: false };
      const box = (e) => { const q = e.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; };
      const d = document.querySelector('[data-testid=act-done]');
      if (!d) return { panel: true, why: '面板出了，右上角没有收起的那一枚' };
      const q = box(d), p = box(panel), t = document.elementFromPoint((q[0] + q[2]) / 2, (q[1] + q[3]) / 2);
      const why = [];
      if (q[0] < 0 || q[1] < 0 || q[2] > innerWidth || q[3] > innerHeight) why.push('出界');
      if (!(t && (t === d || d.contains(t)))) why.push('点不中');
      if (q[0] < p[2] && p[0] < q[2] && q[1] < p[3] && p[1] < q[3]) why.push('压着面板');
      if ([...d.textContent].length > 1) why.push(`写了「${d.textContent}」（只写一个字）`);
      return { panel: true, why: why.join('、'), gua: k.act.state?.gua ?? null };
    }, id);
    if (r.skip || !r.panel) continue;
    panels++;
    if (r.why) { bad.push(`${id}：${r.why}`); continue; }
    if (id.startsWith('xiang:') && r.gua) {
      await page.locator('[data-testid=act-done]').tap();
      const out = await page.waitForFunction(() => !window.__ks.act, null, { timeout: 4000 }).then(() => true, () => false);
      const kept = await page.evaluate((g) => window.__ks.found.has(g), r.gua);
      xiang.push(out && kept ? '' : `${id}（收起=${out}，记下=${kept}）`);
    }
  }
  const xb = xiang.filter(Boolean);
  R.ok(`${size}：出了面板的 ${panels} 样，右上角都有收起的那一枚，看得见、点得中、不压着面板`, panels >= 40 && bad.length === 0, bad.slice(0, 6).join('；'));
  R.ok(`${size}：观象卡 ${xiang.length} 张，点右上角都收起来了、那一卦记进观象册`, xiang.length >= 10 && xb.length === 0, xb.slice(0, 4).join('；'));
  R.ok(`${size}：没有报错`, logs.filter((l) => !/WebSocket|Failed to load|声音没能打开/.test(l)).length === 0, logs.slice(0, 2).join(' | '));
  await ctx.close();
}
process.exitCode = R.done();
await b.close();
