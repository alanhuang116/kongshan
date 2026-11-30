// 小工具打包：vite 构建 → 补 index.html / boot.js → 打成 zip（入口在包根）。
// 用法：npm run build:minitool
import { spawnSync } from 'node:child_process';
import { copyFileSync, rmSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = root + 'dist-minitool';
const zip = root + 'anlewo-minitool.zip';

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

run('npx', ['vite', 'build', '--config', 'vite.minitool.config.ts']);
copyFileSync(root + 'minitool/index.html', out + '/index.html');
copyFileSync(root + 'minitool/boot.js', out + '/boot.js');

rmSync(zip, { force: true });
// 先进入产物目录再压缩目录内容，包根直接是 index.html（不多套一层）
run('tar', ['-a', '-c', '-f', zip, '-C', out, 'index.html', 'app.js', 'boot.js', 'assets']);

const mib = (n) => (n / 1024 / 1024).toFixed(2);
console.log(`\n产物：${zip}`);
console.log(`zip ${mib(statSync(zip).size)} MiB（上限 10 MiB）`);
