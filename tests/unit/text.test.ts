import { describe, expect, it } from 'vitest';
import { LANGUAGES, detectLanguage, isSupportedLanguage, languageZhName } from '../../src/core/languages';
import {
  decodeEntities,
  englishLemmas,
  isTermLike,
  normalizeKey,
  normalizeSelection,
  splitForTranslation,
  stripHtml,
  stripReasoningWrappers,
  summarizeText,
} from '../../src/core/text';

describe('text utilities', () => {
  it('normalises selections and dictionary keys', () => {
    expect(normalizeSelection('  hello\t world \r\n\r\n\r\nnext  ')).toBe('hello world\n\nnext');
    expect(normalizeKey('  “Agent’s”  ')).toBe("agent's");
    expect(normalizeKey('ＤＯＯＭＳＣＲＯＬＬＩＮＧ')).toBe('doomscrolling');
  });

  it('cleans markup and entities from network responses', () => {
    expect(stripHtml('<p>A &amp; B</p><script>bad()</script><sup>1</sup>')).toBe('A & B');
    expect(decodeEntities('&#x4e2d;&#25991; &quot;ok&quot;')).toBe('中文 "ok"');
  });

  it('summarises at a sentence boundary and never throws on short text', () => {
    expect(summarizeText('短句。', 20)).toBe('短句。');
    const long = 'First sentence is here. '.repeat(20);
    const summary = summarizeText(long, 80);
    expect(summary.length).toBeLessThanOrEqual(82);
    expect(/[。.…]$/.test(summary)).toBe(true);
  });

  it('distinguishes terms from passages', () => {
    expect(isTermLike('agent')).toBe(true);
    expect(isTermLike('doomscrolling')).toBe(true);
    expect(isTermLike('检索增强生成')).toBe(true);
    expect(isTermLike('This is a full sentence with a period.')).toBe(false);
    expect(isTermLike('one two three four five six seven')).toBe(false);
    expect(isTermLike('多行\n文本')).toBe(false);
  });

  it('generates lemma candidates for common inflections', () => {
    expect(englishLemmas('agents')).toContain('agent');
    expect(englishLemmas('studies')).toContain('study');
    expect(englishLemmas('running')).toContain('run');
    expect(englishLemmas('prompted')).toContain('prompt');
  });

  it('splits translation text by UTF-8 byte budget without losing content', () => {
    const source = 'Zili keeps context. '.repeat(25) + '中文也会被完整保留。'.repeat(22);
    const chunks = splitForTranslation(source, 120);
    expect(chunks.length).toBeGreaterThan(3);
    const encoder = new TextEncoder();
    for (const chunk of chunks) expect(encoder.encode(chunk).length).toBeLessThanOrEqual(120);
    expect(chunks.join('').replace(/\s+/g, '')).toBe(source.replace(/\s+/g, ''));
    expect(splitForTranslation('   ', 120)).toEqual([]);
  });

  it('strips reasoning wrappers from model responses', () => {
    expect(stripReasoningWrappers('<think>hidden</think>\n{"brief":"ok"}')).toBe('{"brief":"ok"}');
  });
});

describe('language support', () => {
  it('offers a broad set of supported target languages', () => {
    expect(LANGUAGES.length).toBeGreaterThanOrEqual(15);
    expect(isSupportedLanguage('zh-CN')).toBe(true);
    expect(isSupportedLanguage('en')).toBe(true);
    expect(isSupportedLanguage('xx')).toBe(false);
    expect(languageZhName('ja')).toBe('日语');
    expect(languageZhName('unknown')).toBe('unknown');
  });

  it('detects representative languages locally', () => {
    expect(detectLanguage('The context window is important.')).toBe('en');
    expect(detectLanguage('大语言模型正在改变工作方式。')).toBe('zh-CN');
    expect(detectLanguage('これは日本語の文章です。')).toBe('ja');
    expect(detectLanguage('한국어 문장입니다.')).toBe('ko');
    expect(detectLanguage('Это русское предложение.')).toBe('ru');
    expect(detectLanguage('هذه جملة عربية.')).toBe('ar');
    expect(detectLanguage('Der Kontext ist wichtig und die Bedeutung klar.')).toBe('de');
    expect(detectLanguage('Le contexte est une chose importante dans ce texte.')).toBe('fr');
  });
});
