/**
 * TapTap 构建后处理：只给 TapTap 包体注入竖屏锁定，正式站构建不跑这一步。
 *
 * 为什么不在源码里写死：index.html 与 manifest.webmanifest 是 master 与 dev_taptap 共用的，
 * 写死 portrait / 方向 meta 会把正式站（横屏）也强制竖屏。所以 TapTap 专属的方向锁
 * 一律在构建后注入 dist，源码保持原样。
 *
 * 用法（在 kongshan 根目录）：
 *   node scripts/taptap-postbuild.mjs [distDir]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'dist');

// 1) index.html：在 viewport meta 后插入方向锁定 meta（安卓 X5 / UC 等内核认这些）
const indexPath = join(dist, 'index.html');
if (!existsSync(indexPath)) {
  console.error(`[taptap-postbuild] 找不到 ${indexPath}：先 npm run build`);
  process.exit(1);
}
let html = readFileSync(indexPath, 'utf8');
if (!html.includes('name="screen-orientation"')) {
  const meta = [
    '    <meta name="screen-orientation" content="portrait" />',
    '    <meta name="x5-orientation" content="portrait" />',
    '    <meta name="x5-page-mode" content="app" />',
    '',
  ].join('\n');
  const next = html.replace(/(<meta name="viewport"[^>]*\/>)\r?\n/, `$1\n${meta}`);
  if (next === html) {
    console.warn('[taptap-postbuild] index.html: 没找到 viewport meta，方向 meta 未注入');
  } else {
    writeFileSync(indexPath, next);
    console.log('[taptap-postbuild] index.html: 已注入方向锁定 meta');
  }
} else {
  console.log('[taptap-postbuild] index.html: 已有方向 meta，跳过');
}

// 2) manifest.webmanifest：orientation 改成 portrait（PWA 安装时锁竖屏）
const manPath = join(dist, 'manifest.webmanifest');
if (!existsSync(manPath)) {
  console.warn('[taptap-postbuild] 没有 manifest.webmanifest，跳过');
} else {
  const man = readFileSync(manPath, 'utf8');
  if (/"orientation":\s*"any"/.test(man)) {
    writeFileSync(manPath, man.replace(/"orientation":\s*"any"/, '"orientation": "portrait"'));
    console.log('[taptap-postbuild] manifest: orientation -> portrait');
  } else {
    console.log('[taptap-postbuild] manifest: 无需改动');
  }
}
