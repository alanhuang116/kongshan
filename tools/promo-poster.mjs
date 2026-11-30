// 生成 TapTap 宣传图（16:9 与 1:1）：纸上裱着园景，只留游戏标题，不加副标题、文案与落款。
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'shots', 'tap');
const font = (p) => 'file:///' + join(ROOT, 'node_modules', p).replaceAll('\\', '/');

const grain = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3'/><feColorMatrix type='saturate' values='0'/></filter><rect width='240' height='240' filter='url(%23n)' opacity='0.5'/></svg>`,
)}")`;

function html({ w, h, square }) {
  return `<html><head><meta charset="utf-8">
<link rel="stylesheet" href="${font('@fontsource/ma-shan-zheng/400.css')}">
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  html,body{width:${w}px;height:${h}px;overflow:hidden;background:#f2ebdd}
  body{position:relative}
  .paper{position:absolute;inset:0;background:radial-gradient(120% 90% at 20% 6%,#fbf6ea 0%,#f2ebdd 46%,#e8ddc9 100%)}
  .grain{position:absolute;inset:0;background-image:${grain};background-size:240px;opacity:.05;mix-blend-mode:multiply}
  .edge{position:absolute;inset:0;box-shadow:inset 0 0 230px 60px rgba(120,100,74,.15)}
  .title{font-family:'Ma Shan Zheng',cursive;color:#15120d;text-shadow:0 0 20px rgba(21,18,13,.12)}
  .frame{position:absolute;background:#fbf7ee;border:1px solid rgba(88,72,52,.28);
     box-shadow:0 34px 66px -18px rgba(64,48,30,.32)}
  .frame::before{content:'';position:absolute;inset:-13px;background:#eee4d1;border:1px solid rgba(88,72,52,.15);
     z-index:-1;transform:rotate(.45deg)}
  .shot{width:100%;height:100%;object-fit:cover;display:block}
</style></head><body>
<div class="paper"></div><div class="grain"></div><div class="edge"></div>
${
  square
    ? `<div class="frame" style="left:96px;top:92px;width:1408px;height:892px;padding:18px">
         <img class="shot" src="src-yard.jpg">
       </div>
       <div class="title" style="position:absolute;left:104px;top:1074px;font-size:218px;line-height:1.06;letter-spacing:.08em">安乐窝</div>`
    : `<div class="frame" style="left:706px;top:168px;width:1606px;height:903px;padding:18px">
         <img class="shot" src="src-grove.jpg">
       </div>
       <div class="title" style="position:absolute;left:150px;top:236px;font-size:236px;line-height:1.06;letter-spacing:.04em;writing-mode:vertical-rl">安乐窝</div>`
}
</body></html>`;
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--hide-scrollbars', '--font-render-hinting=none'] });
writeFileSync(join(OUT, 'poster-src.html'), '<html><body></body></html>');
async function render(name, w, h, square) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.goto('file:///' + join(OUT, 'poster-src.html').replaceAll('\\', '/'), { waitUntil: 'load' });
  await page.setContent(html({ w, h, square }), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  const buf = await page.screenshot({ type: 'jpeg', quality: 93 });
  writeFileSync(join(OUT, name), buf);
  console.log(name, `${w}x${h}`, buf.length);
  await page.close();
}
await render('promo-16x9-v3.jpg', 2400, 1350, false);
await render('promo-1x1-v3.jpg', 1600, 1600, true);
await browser.close();
