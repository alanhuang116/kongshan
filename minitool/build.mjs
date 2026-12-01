// 小工具打包：vite 构建 → 字体子集化 → 补 index.html / boot.js → 打成 zip（入口在包根）。
// 用法：npm run build:minitool
// 字体子集化需要 Python + fonttools + brotli，可用 MINITOOL_PYTHON 指定解释器路径。
import { spawnSync } from 'node:child_process';
import { copyFileSync, rmSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = root + 'dist-minitool';
const zip = root + 'anlewo-minitool.zip';
const python = process.env.MINITOOL_PYTHON || 'python';

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

run('npx', ['vite', 'build', '--config', 'vite.minitool.config.ts']);
// 三款字体按包内用字重新子集：13.86 MiB 的分片 → 约 6.8 MiB 的单文件
run(python, ['minitool/subset_fonts.py', '--dist', 'dist-minitool', '--css', 'src/app/styles/fonts.css']);
copyFileSync(root + 'minitool/index.html', out + '/index.html');
copyFileSync(root + 'minitool/boot.js', out + '/boot.js');

rmSync(zip, { force: true });
// 先进入产物目录再压缩目录内容，包根直接是 index.html（不多套一层）
run('tar', ['-a', '-c', '-f', zip, '-C', out, 'index.html', 'app.js', 'boot.js', 'assets']);

const mib = (n) => (n / 1024 / 1024).toFixed(2);
console.log(`\n产物：${zip}`);
console.log(`zip ${mib(statSync(zip).size)} MiB（上限 10 MiB）`);
