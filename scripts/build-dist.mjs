#!/usr/bin/env node
// scripts/build-dist.mjs — Đóng gói thư mục dist/ sạch chỉ gồm tệp tĩnh PWA được phép công khai
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');

const ALLOWED_FILES = ['index.html', 'manifest.json', 'sw.js', '_headers'];
const ALLOWED_DIRS = ['css', 'js', 'icons'];
const FORBIDDEN_ENTRIES = [
  '.git',
  '.agents',
  '.venv',
  '.tools',
  'server.py',
  'cloudflare',
  'reports',
  'tests',
  'nodejs',
  'node_modules',
  'package.json',
  'index.old.html',
];

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

for (const file of ALLOWED_FILES) {
  const src = join(ROOT, file);
  if (!existsSync(src)) throw new Error(`Thiếu tệp bắt buộc: ${file}`);
  cpSync(src, join(DIST, file));
}

for (const dir of ALLOWED_DIRS) {
  const src = join(ROOT, dir);
  if (!existsSync(src)) throw new Error(`Thiếu thư mục bắt buộc: ${dir}`);
  cpSync(src, join(DIST, dir), { recursive: true });
}

// Kiểm tra an toàn sau khi đóng gói: tuyệt đối không lọt tệp/thư mục nội bộ
const topEntries = new Set(readdirSync(DIST));
for (const bad of FORBIDDEN_ENTRIES) {
  if (topEntries.has(bad)) {
    throw new Error(`Phát hiện tệp nội bộ lọt vào dist/: ${bad}`);
  }
}

console.log(
  'Đã đóng gói dist/ sạch gồm %d mục tĩnh PWA: %s',
  topEntries.size,
  [...topEntries].sort().join(', '),
);
