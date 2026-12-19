import bundledLexicon from '../data/lexicon.json';
import { chooseSense, countKeyword, detectDomains, domainScores } from './context';
import { englishLemmas, normalizeKey } from './text';
import type { Domain, LexiconEntry, LexiconHit, LexiconPack, LexiconSense } from './types';

const VALID_DOMAINS = new Set<Domain>([
  'ai', 'tech', 'medicine', 'law', 'finance', 'internet', 'gaming', 'academic', 'everyday',
]);

export const BUNDLED_LEXICON = bundledLexicon as unknown as LexiconPack;

function asString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLength);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Runtime validator for bundled and remotely downloaded lexicon feeds. */
export function validateLexiconPack(input: unknown): { ok: true; pack: LexiconPack } | { ok: false; error: string } {
  if (!isRecord(input)) return { ok: false, error: '词库文件不是对象' };
  if (input.schemaVersion !== 1) return { ok: false, error: '不支持的词库格式版本' };
  const version = asString(input.version, 40);
  const updatedAt = asString(input.updatedAt, 40);
  if (!version || !updatedAt) return { ok: false, error: '词库缺少版本或更新日期' };
  if (!Array.isArray(input.entries)) return { ok: false, error: '词库缺少 entries 数组' };
  if (input.entries.length > 5000) return { ok: false, error: '词库条目过多，已拒绝' };

  const entries: LexiconEntry[] = [];
  const seen = new Set<string>();
  for (const raw of input.entries) {
    if (!isRecord(raw)) continue;
    const term = asString(raw.term, 64);
    const brief = asString(raw.brief, 260);
    if (!term || !brief || seen.has(normalizeKey(term))) continue;
    if (!Array.isArray(raw.senses) || raw.senses.length === 0) continue;
    const senses: LexiconSense[] = [];
    for (const rawSense of raw.senses.slice(0, 8)) {
      if (!isRecord(rawSense)) continue;
      const domain = rawSense.domain as Domain;
      const label = asString(rawSense.label, 80);
      const meaning = asString(rawSense.meaning, 700);
      if (!VALID_DOMAINS.has(domain) || !label || !meaning) continue;
      const keywords = Array.isArray(rawSense.keywords)
        ? rawSense.keywords.map((item) => asString(item, 48)).filter((item): item is string => Boolean(item)).slice(0, 24)
        : undefined;
      senses.push({
        domain,
        label,
        meaning,
        keywords,
        note: asString(rawSense.note, 400),
        example: asString(rawSense.example, 400),
      });
    }
    if (senses.length === 0) continue;
    const aliases = Array.isArray(raw.aliases)
      ? raw.aliases.map((item) => asString(item, 64)).filter((item): item is string => Boolean(item)).slice(0, 12)
      : undefined;
    const tags = Array.isArray(raw.tags)
      ? raw.tags.map((item) => asString(item, 24)).filter((item): item is string => Boolean(item)).slice(0, 8)
      : undefined;
    seen.add(normalizeKey(term));
    entries.push({
      term,
      aliases,
      language: asString(raw.language, 12),
      phonetic: asString(raw.phonetic, 64),
      brief,
      tags,
      trending: raw.trending === true,
      addedAt: asString(raw.addedAt, 24),
      senses,
    });
  }
  if (entries.length === 0) return { ok: false, error: '词库没有有效词条' };
  return { ok: true, pack: { schemaVersion: 1, version, updatedAt, entries } };
}

export function normalizePack(input: unknown): LexiconPack {
  const result = validateLexiconPack(input);
  if (!result.ok) throw new Error(`内置词库无效：${result.error}`);
  return result.pack;
}

/** Remote entries override bundled entries with the same term; other bundled entries remain. */
export function mergeLexiconPacks(base: LexiconPack, incoming: LexiconPack): LexiconPack {
  const merged = new Map<string, LexiconEntry>();
  for (const entry of base.entries) merged.set(normalizeKey(entry.term), entry);
  for (const entry of incoming.entries) merged.set(normalizeKey(entry.term), entry);
  return {
    schemaVersion: 1,
    version: incoming.version || base.version,
    updatedAt: incoming.updatedAt || base.updatedAt,
    entries: [...merged.values()],
  };
}

export function compareVersions(a: string, b: string): number {
  const parse = (value: string) => value.split(/[^0-9]+/).filter(Boolean).map((part) => Number.parseInt(part, 10));
  const left = parse(a);
  const right = parse(b);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return a.localeCompare(b);
}

interface IndexedEntry {
  key: string;
  entry: LexiconEntry;
}

function buildIndex(pack: LexiconPack): Map<string, IndexedEntry> {
  const index = new Map<string, IndexedEntry>();
  for (const entry of pack.entries) {
    const key = normalizeKey(entry.term);
    if (!key) continue;
    index.set(key, { key, entry });
    for (const alias of entry.aliases ?? []) {
      const aliasKey = normalizeKey(alias);
      if (aliasKey && !index.has(aliasKey)) index.set(aliasKey, { key: aliasKey, entry });
    }
  }
  return index;
}

const indexCache = new WeakMap<LexiconPack, Map<string, IndexedEntry>>();

function getIndex(pack: LexiconPack): Map<string, IndexedEntry> {
  let index = indexCache.get(pack);
  if (!index) {
    index = buildIndex(pack);
    indexCache.set(pack, index);
  }
  return index;
}

export function findLexiconEntry(pack: LexiconPack, text: string): { entry: LexiconEntry; matchedText: string } | null {
  const key = normalizeKey(text);
  if (!key) return null;
  const index = getIndex(pack);
  const direct = index.get(key);
  if (direct) return { entry: direct.entry, matchedText: key };
  if (/^[a-z][a-z' -]*$/.test(key)) {
    for (const lemma of englishLemmas(key)) {
      const hit = index.get(lemma);
      if (hit) return { entry: hit.entry, matchedText: key };
    }
  }
  return null;
}

function makeHit(entry: LexiconEntry, context: string, matchedText: string): LexiconHit {
  // A lexicon entry's own words are not "context"; strip the headword to avoid self-biasing.
  const contextWithoutTerm = context.replace(new RegExp(entry.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' ');
  const choice = chooseSense(entry, contextWithoutTerm);
  const sense = choice.sense;
  return {
    term: entry.term,
    matchedText,
    entry,
    sense,
    otherSenses: entry.senses.filter((candidate) => candidate !== sense),
    domain: sense.domain,
  };
}

export function matchLexicon(pack: LexiconPack, text: string, context = ''): LexiconHit | null {
  const match = findLexiconEntry(pack, text);
  if (!match) return null;
  return makeHit(match.entry, context, match.matchedText);
}

/**
 * Find lexicon terms inside a passage. Longer surface forms win; overlapping matches are dropped.
 * Matches are ranked by contextual domain affinity, then by text length.
 */
export function findLexiconInPassage(pack: LexiconPack, passage: string, context = passage): LexiconHit[] {
  const haystack = passage.normalize('NFKC').toLowerCase();
  const candidates: { hit: LexiconHit; start: number; end: number; affinity: number; surfaceLength: number }[] = [];
  const scores = domainScores(context);
  const contextDomains = new Set(detectDomains(context));

  for (const entry of pack.entries) {
    const forms = [entry.term, ...(entry.aliases ?? [])];
    for (const form of forms) {
      const needle = normalizeKey(form);
      if (!needle) continue;
      // Latin forms are matched on token boundaries; CJK forms can be substrings.
      const ascii = /^[a-z0-9][a-z0-9 '-]*$/i.test(needle);
      let index = 0;
      let found = 0;
      while (found < 2) {
        let at: number;
        if (ascii) {
          const pattern = new RegExp(`(?<![a-z0-9])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`, 'g');
          pattern.lastIndex = index;
          const match = pattern.exec(haystack);
          if (!match) break;
          at = match.index;
          index = match.index + match[0].length;
        } else {
          at = haystack.indexOf(needle, index);
          if (at < 0) break;
          index = at + needle.length;
        }
        const hit = makeHit(entry, context, form);
        const affinity = (hit.entry.trending ? 0.3 : 0) + (hit.domain ? scores[hit.domain] ?? 0 : 0) + (contextDomains.has(hit.domain) ? 1.5 : 0);
        candidates.push({
          hit,
          start: at,
          end: at + needle.length,
          affinity,
          surfaceLength: needle.length,
        });
        found += 1;
      }
    }
  }

  candidates.sort((a, b) => (b.affinity - a.affinity) || (b.surfaceLength - a.surfaceLength) || a.start - b.start);
  const chosen: typeof candidates = [];
  for (const candidate of candidates) {
    const overlaps = chosen.some((existing) => {
      // Allow same entry at different positions, but do not let overlapping surfaces stack up.
      return candidate.start < existing.end && existing.start < candidate.end;
    });
    if (overlaps) continue;
    if (chosen.some((existing) => normalizeKey(existing.hit.term) === normalizeKey(candidate.hit.term) && existing.start === candidate.start)) continue;
    chosen.push(candidate);
    if (chosen.length >= 5) break;
  }
  return chosen.sort((a, b) => a.start - b.start).map((candidate) => candidate.hit);
}

/** Score how strongly a context points at a specific sense; exported for tests and UI copy. */
export function senseContextScore(entry: LexiconEntry, sense: LexiconSense, context: string): number {
  const choice = chooseSense(entry, context);
  return choice.sense === sense ? 100 + choice.score : choice.score;
}

/** Count lexicon terms actually present in a text; handy for tests of trend coverage. */
export function countLexiconMentions(pack: LexiconPack, text: string): number {
  let total = 0;
  for (const entry of pack.entries) {
    total += countKeyword(text, entry.term);
  }
  return total;
}
