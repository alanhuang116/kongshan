// 生成 src/app/styles/fonts.css：霞鹜文楷、马善政毛笔楷书的 @font-face。
// 原样照抄字体包里按 unicode-range 分好的片（浏览器只下用到的那几片），只留 woff2。
// 思源宋体（Noto Serif SC）不再自带：三套中文字体加起来有三十多 MB、首开要发几十个字体请求，
// 而宋体只用在极小的注脚上，改用系统宋体即可（base.css 的 --serif 栈）。
// 文楷用 swap：字还没到时先拿系统楷体顶上，正文与加载页不会空着；毛笔字仍用 block，免得标题闪一下。
// 字体包升级后重跑：npm run fonts
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const sources = [
  ['lxgw-wenkai-webfont/lxgwwenkai-regular.css', 'swap'],
  ['@fontsource/ma-shan-zheng/400.css', 'block'],
];
let out = '/* 由 tools/fonts.mjs 生成，勿手改。 */\n', faces = 0;
for (const [s, display] of sources) {
  const dir = s.slice(0, s.lastIndexOf('/') + 1);
  let css = readFileSync(root + 'node_modules/' + s, 'utf8');
  css = css.replace(/font-display:\s*swap/g, `font-display: ${display}`);
  css = css.replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g, '');
  css = css.replace(/url\((['"]?)\.\/([^'")]+)\1\)/g, (_, q, p) => `url(${q}../../../node_modules/${dir}${p}${q})`);
  faces += (css.match(/@font-face/g) ?? []).length;
  out += `\n/* —— ${s} —— */\n${css}\n`;
}
writeFileSync(root + 'src/app/styles/fonts.css', out);
console.log(`src/app/styles/fonts.css：${faces} 个 @font-face，${(out.length / 1024).toFixed(0)} KB`);
