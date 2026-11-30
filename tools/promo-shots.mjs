// 截一张不带界面的园景，做宣传图底图。
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const shots = [
  { name: 'src-grove', q: 's=grove&season=spring&t=day&w=clear' },
  { name: 'src-pavilion', q: 's=pavilion&season=spring&t=dawn&w=mist' },
  { name: 'src-yard', q: 's=yard&season=autumn&t=dusk&w=clear' },
  { name: 'src-ferry', q: 's=ferry&season=spring&t=day&w=clear' },
];

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--hide-scrollbars'],
});
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
for (const s of shots) {
  const page = await ctx.newPage();
  // 不连同步服务：否则会弹邮箱登录，挡住园景
  await page.route('**/api/anlewo/**', (r) => r.abort());
  await page.goto(`http://localhost:3800/?auto=1&ui=0&flow=0&q=high&${s.q}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 180000 });
  await page.waitForTimeout(2500);
  const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
  writeFileSync(`shots/tap/${s.name}.jpg`, buf);
  console.log(s.name, buf.length);
  await page.close();
}
await browser.close();
