#!/usr/bin/env node
// Copy the published lexicon pack into the bundled data and refresh its manifest.
// Usage: npm run lexicon:sync
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publishedPath = path.join(root, 'lexicon', 'lexicon.json');
const bundledPath = path.join(root, 'src', 'data', 'lexicon.json');
const manifestPath = path.join(root, 'lexicon', 'manifest.json');

const bytes = fs.readFileSync(publishedPath);
let pack;
try {
  pack = JSON.parse(bytes.toString('utf8'));
} catch (error) {
  console.error(`无法解析 lexicon/lexicon.json：${error.message}`);
  process.exit(1);
}
if (!Array.isArray(pack.entries)) {
  console.error('lexicon/lexicon.json 缺少 entries 数组');
  process.exit(1);
}

fs.mkdirSync(path.dirname(bundledPath), { recursive: true });
fs.writeFileSync(bundledPath, bytes);
const manifest = {
  schemaVersion: pack.schemaVersion ?? 1,
  version: pack.version,
  updatedAt: pack.updatedAt,
  url: './lexicon.json',
  count: pack.entries.length,
  sha256: createHash('sha256').update(bytes).digest('hex'),
};
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(
  `已同步 ${manifest.count} 个词条到内置词库；词库版本 ${manifest.version}，SHA-256 ${manifest.sha256.slice(0, 12)}…`,
);
