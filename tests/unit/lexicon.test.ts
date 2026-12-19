import { describe, expect, it } from 'vitest';
import { contextDomains } from '../../src/core/lookup';
import {
  BUNDLED_LEXICON,
  compareVersions,
  countLexiconMentions,
  findLexiconInPassage,
  matchLexicon,
  mergeLexiconPacks,
  validateLexiconPack,
} from '../../src/core/lexicon';
import { chooseSense } from '../../src/core/context';
import { normalizePack } from '../../src/core/lexicon';

describe('bundled lexicon', () => {
  it('is a valid, sizable pack with unique headwords and trending terms', () => {
    const validated = validateLexiconPack(BUNDLED_LEXICON);
    expect(validated.ok).toBe(true);
    expect(BUNDLED_LEXICON.entries.length).toBeGreaterThanOrEqual(80);
    const terms = BUNDLED_LEXICON.entries.map((entry) => entry.term.toLowerCase());
    expect(new Set(terms).size).toBe(terms.length);
    expect(BUNDLED_LEXICON.entries.filter((entry) => entry.trending).length).toBeGreaterThanOrEqual(20);
    for (const entry of BUNDLED_LEXICON.entries) {
      expect(entry.brief.length).toBeGreaterThan(0);
      expect(entry.senses.length).toBeGreaterThan(0);
      for (const sense of entry.senses) {
        expect(sense.meaning.length).toBeGreaterThan(0);
        expect(sense.keywords?.length ?? 0).toBeGreaterThan(0);
      }
    }
  });

  it('rejects malformed packs without crashing', () => {
    expect(validateLexiconPack(null).ok).toBe(false);
    expect(validateLexiconPack({ schemaVersion: 2 }).ok).toBe(false);
    expect(validateLexiconPack({ schemaVersion: 1, version: '1', updatedAt: 'x', entries: [] }).ok).toBe(false);
    expect(() => normalizePack({})).toThrow();
  });

  it('chooses domain-specific senses from context', () => {
    const ai = matchLexicon(BUNDLED_LEXICON, 'agent', 'LLM agents can call tools, use memory and plan tasks.');
    expect(ai?.sense.domain).toBe('ai');
    expect(ai?.sense.label).toContain('智能体');
    const legal = matchLexicon(
      BUNDLED_LEXICON,
      'agent',
      'The principal signed a contract authorising the agent to act on their behalf; agency law applies.',
    );
    expect(legal?.sense.domain).toBe('law');
    expect(legal?.otherSenses.length).toBeGreaterThan(0);
    const finance = matchLexicon(BUNDLED_LEXICON, 'benchmark', 'The fund tracks a market index benchmark for valuation.');
    expect(finance?.sense.domain).toBe('finance');
  });

  it('matches inflected forms and aliases', () => {
    expect(matchLexicon(BUNDLED_LEXICON, 'prompts', 'Write a prompt for the language model.')?.term).toBe('prompt');
    expect(matchLexicon(BUNDLED_LEXICON, 'real estate agent', 'A real estate agent helped us buy the house.')?.term).toBe('agent');
  });

  it('extracts contextual terms from a passage and ignores substrings in unrelated words', () => {
    const passage = 'An AI agent uses a prompt and a context window to plan tasks.';
    const hits = findLexiconInPassage(BUNDLED_LEXICON, passage);
    const terms = hits.map((hit) => hit.term.toLowerCase());
    expect(terms).toContain('prompt');
    expect(terms).toContain('agent');
    expect(terms.length).toBeLessThanOrEqual(5);
    expect(countLexiconMentions(BUNDLED_LEXICON, passage)).toBeGreaterThanOrEqual(2);
    const dense =
      'An AI agent uses a prompt, a context window and retrieval-augmented generation to reduce hallucination. The benchmark measures alignment.';
    expect(findLexiconInPassage(BUNDLED_LEXICON, dense).length).toBeLessThanOrEqual(5);
    expect(contextDomains('The benchmark evaluates hallucinations in LLM agents.')).toContain('ai');
  });

  it('detects when context is empty and falls back to the primary sense', () => {
    const entry = BUNDLED_LEXICON.entries.find((item) => item.term === 'agent')!;
    expect(chooseSense(entry, '').sense).toBe(entry.senses[0]);
  });

  it('merges newer entries over base entries and compares versions', () => {
    const remote = {
      ...BUNDLED_LEXICON,
      version: '2026.12.9',
      updatedAt: '2026-12-19',
      entries: [
        {
          ...BUNDLED_LEXICON.entries[0],
          term: 'agent',
          brief: '更新后的概述',
        },
        {
          term: 'neondrip',
          brief: '一种高饱和、未来感的数字视觉风格。',
          trending: true,
          senses: [{ domain: 'internet' as const, label: '网络 · 视觉风格', meaning: '以霓虹色与高对比光影为特征的风格。', keywords: ['视觉', 'neon'] }],
        },
      ],
    };
    const merged = mergeLexiconPacks(BUNDLED_LEXICON, remote);
    expect(merged.version).toBe('2026.12.9');
    expect(merged.entries.length).toBe(BUNDLED_LEXICON.entries.length + 1);
    expect(merged.entries.find((entry) => entry.term === 'agent')?.brief).toBe('更新后的概述');
    expect(compareVersions('2026.12.10', '2026.12.9')).toBeGreaterThan(0);
    expect(compareVersions('2026.12.1', '2026.12.1')).toBe(0);
  });
});
