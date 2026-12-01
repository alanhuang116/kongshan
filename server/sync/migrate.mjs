#!/usr/bin/env node
/**
 * 按文件名顺序执行仓库里全部的 db/V*.sql（幂等），并逐份报告跑没跑成。
 *
 * 为什么要这个脚本：线上/测试机没有 psql 也能补表；而且它只读仓库里那些 SQL 文件，
 * 不内联任何 SQL 文本，也不打印任何连接串。
 *
 * 注意：V1 里有一条 `CREATE EXTENSION IF NOT EXISTS pgcrypto`（需要合适权限）。
 * 已经建过就是 no-op；权限不够会报错但不会中断后面的文件——错误逐条列出来。
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';
import { createPool, ping, schemaStatus } from './db.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
/**
 * 迁移脚本所在目录：仓库里是 `<repo>/db`；镜像里 `db/` 被拷到 `/app/db`
 * （`server/sync/Dockerfile`），用 `MIGRATIONS_DIR` 指过去——否则 `../..` 会跑出镜像。
 */
const DB_DIR = process.env.MIGRATIONS_DIR ? resolve(process.env.MIGRATIONS_DIR) : join(HERE, '..', '..', 'db');

/** 按版本号（V1、V2、V3…）排序，同版本号再按名字 */
function migrationFiles() {
  return readdirSync(DB_DIR)
    .filter((f) => /^V\d+__.+\.sql$/.test(f))
    .sort((a, b) => {
      const na = Number(a.slice(1).split('__')[0]);
      const nb = Number(b.slice(1).split('__')[0]);
      return na - nb || a.localeCompare(b);
    })
    .map((f) => join(DB_DIR, f));
}

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    console.error('[migrate] 读配置失败：' + (err?.message ?? 'unknown'));
    process.exit(1);
  }

  let files;
  try {
    files = migrationFiles();
  } catch (err) {
    console.error(`[migrate] 读不到 ${DB_DIR}：${err?.message ?? 'unknown'}`);
    process.exit(1);
  }
  if (files.length === 0) {
    console.error(`[migrate] ${DB_DIR} 里没有 V*.sql`);
    process.exit(1);
  }

  const pool = createPool(config);
  let failedFiles = 0;
  try {
    await ping(pool);
    for (const file of files) {
      const name = file.split(/[\\/]/).pop();
      let sql;
      try {
        sql = readFileSync(file, 'utf8');
      } catch (err) {
        console.error(`[migrate] ✗ ${name} 读不到：${err?.message ?? 'unknown'}`);
        failedFiles += 1;
        continue;
      }
      try {
        // 每份文件本身都是幂等的（IF NOT EXISTS / DROP THEN ADD），一把执行
        await pool.query(sql);
        console.log(`[migrate] ✓ ${name}`);
      } catch (err) {
        console.error(`[migrate] ✗ ${name}：${err?.message ?? 'unknown'}`);
        failedFiles += 1;
      }
    }

    // 回读关键对象，确认"跑过"与"真的在"一致（与 /health 的 schema 字段同一口径）
    const schema = await schemaStatus(pool);
    console.log(`[migrate] 六张表：${schema.missing.length === 0 ? '齐' : '缺 ' + schema.missing.join(', ')}`);
    console.log(`[migrate] payload 上限约束：${schema.payloadLimit ? '在' : '缺！'}`);
    console.log(`[migrate] V7 归属键（存档挂身份 user_id）：${schema.ownerV7 ? '已应用' : '缺！'}`);
    console.log(`[migrate] V6 多设备（身份可挂多台）：${schema.multiDeviceV6 ? '已应用' : '缺！'}`);
    if (!schema.ok) failedFiles += 1;
  } catch (err) {
    console.error('[migrate] 失败：' + (err?.message ?? 'unknown'));
    failedFiles += 1;
  } finally {
    await pool.end().catch(() => {});
  }

  if (failedFiles > 0) {
    console.error(`[migrate] 有 ${failedFiles} 处没跑成，见上。`);
    process.exitCode = 1;
  } else {
    console.log('[migrate] 全部就绪（幂等，可重复执行）。');
  }
}

main().catch((err) => {
  console.error('[migrate] 崩了：' + (err?.message ?? 'unknown'));
  process.exit(1);
});
