#!/usr/bin/env node
// Dependency-free contributor check for bundled and published lexicon packs.
// Usage: npm run validate:lexicon
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOMAINS = new Set(['ai', 'tech', 'medicine', 'law', 'finance', 'internet', 'gaming', 'academic', 'everyday']);
const errors = [];
const warningList = [];

function readJson(relative) {
  const file = path.join(root, relative);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    errors.push(`${relative}: 无法读取或解析 JSON — ${error.message}`);
    return null;
  }
}

function validate(relative, isPublished) {
  const pack = readJson(relative);
  if (!pack) return { count: 0, senses: 0, trending: 0 };
  if (pack.schemaVersion !== 1) errors.push(`${relative}: schemaVersion 必须为 1`);
  if (typeof pack.version !== 'string' || !/^\d{4}\.\d{1,2}(\.\d+)?$/.test(pack.version)) {
    errors.push(`${relative}: version 应为 YYYY.M 或 YYYY.M.D（当前 ${pack.version}）`);
  }
  if (typeof pack.updatedAt !== 'string' || Number.isNaN(Date.parse(pack.updatedAt))) {
    errors.push(`${relative}: updatedAt 必须是可解析的日期字符串`);
  }
  if (!Array.isArray(pack.entries) || pack.entries.length === 0) {
    errors.push(`${relative}: entries 必须是非空数组`);
    return { count: 0, senses: 0, trending: 0 };
  }
  const seenTerms = new Set();
  let senseCount = 0;
  let trending = 0;
  for (const [i, entry] of pack.entries.entries()) {
    const where = `${relative} entries[${i}]`;
    const term = entry?.term;
    if (typeof term !== 'string' || !term.trim()) {
      errors.push(`${where}: 缺少 term`);
      continue;
    }
    const key = term.trim().toLowerCase();
    if (seenTerms.has(key)) errors.push(`${where}: 重复词条 “${term}”`);
    seenTerms.add(key);
    if (typeof entry.brief !== 'string' || entry.brief.trim().length < 6) errors.push(`${where} (${term}): brief 太短或缺失`);
    if (entry.brief && entry.brief.length > 100) warningList.push(`${where} (${term}): brief 超过 100 字符`);
    if (entry.language && !['en', 'zh', 'zh-CN'].includes(entry.language)) {
      warningList.push(`${where} (${term}): language 为 ${entry.language}`);
    }
    if (!Array.isArray(entry.senses) || entry.senses.length === 0) {
      errors.push(`${where} (${term}): 至少需要一个义项`);
      continue;
    }
    if (entry.trending === true) trending += 1;
    const seenDomains = new Set();
    for (const [j, sense] of entry.senses.entries()) {
      const senseWhere = `${where} (${term}) senses[${j}]`;
      if (!DOMAINS.has(sense.domain)) errors.push(`${senseWhere}: 未知领域 ${sense.domain}`);
      if (!sense.label || !sense.meaning) errors.push(`${senseWhere}: 缺少 label 或 meaning`);
      if (seenDomains.has(sense.domain)) errors.push(`${senseWhere}: 同一词条重复领域 ${sense.domain}`);
      seenDomains.add(sense.domain);
      if (sense.keywords && (!Array.isArray(sense.keywords) || sense.keywords.length < 2)) {
        errors.push(`${senseWhere}: keywords 至少两个`);
      }
      if (!sense.note && !sense.example) warningList.push(`${senseWhere}: 建议补充 note 或 example`);
      senseCount += 1;
    }
  }
  if (isPublished) {
    const manifest = readJson('lexicon/manifest.json');
    if (manifest) {
      if (manifest.count !== pack.entries.length) {
        errors.push(`lexicon/manifest.json: count=${manifest.count}，实际 ${pack.entries.length}`);
      }
      if (manifest.sha256) {
        const bytes = fs.readFileSync(path.join(root, relative));
        const actual = createHash('sha256').update(bytes).digest('hex');
        if (actual !== manifest.sha256) errors.push(`lexicon/manifest.json: sha256 不匹配（实际 ${actual}）`);
      }
    }
  }
  return { count: pack.entries.length, senses: senseCount, trending };
}

const bundled = validate('src/data/lexicon.json', false);
const publishedPath = path.join(root, 'lexicon', 'lexicon.json');
let published = null;
if (fs.existsSync(publishedPath)) published = validate('lexicon/lexicon.json', true);
if (published) {
  const a = fs.readFileSync(path.join(root, 'src/data/lexicon.json'));
  const b = fs.readFileSync(publishedPath);
  if (!a.equals(b)) errors.push('src/data/lexicon.json 与 lexicon/lexicon.json 内容不一致');
}

console.log(`字里词库校验 · 内置包 ${bundled.count} 词 / ${bundled.senses} 义项 / ${bundled.trending} 热词`);
if (published) console.log(`发布包 ${published.count} 词 / ${published.senses} 义项 / ${published.trending} 热词`);
if (warningList.length) {
  console.log(`提示 ${warningList.length} 条：`);
  for (const item of warningList.slice(0, 20)) console.log(`  - ${item}`);
}
if (errors.length) {
  console.error(`\n校验失败（${errors.length}）：`);
  for (const item of errors) console.error(`  - ${item}`);
  process.exit(1);
}
console.log('词库结构、释义与发布包一致性校验通过。');
