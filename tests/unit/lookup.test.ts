import { describe, expect, it } from 'vitest';
import { LookupInputError, lookup, lookupCacheKey } from '../../src/core/lookup';
import type { HttpFn, HttpRequest, LookupRequest } from '../../src/core/types';

const json = (body: unknown, status = 200) => ({ status, text: JSON.stringify(body), headers: {} });

function mockNetwork(overrides?: (request: HttpRequest) => unknown | undefined): HttpFn {
  return async (request) => {
    const custom = overrides?.(request);
    if (custom !== undefined) {
      if (typeof custom === 'object' && custom && 'status' in custom && 'text' in custom) return custom as any;
      return json(custom);
    }
    const url = request.url;
    if (url.includes('api.dictionaryapi.dev')) {
      return json([
        {
          word: 'serendipity',
          phonetic: '/ˌserənˈdɪpəti/',
          meanings: [
            {
              partOfSpeech: 'noun',
              definitions: [{ definition: 'The occurrence of pleasant events by chance.', example: 'Finding the book was pure serendipity.' }],
            },
          ],
        },
      ]);
    }
    if (url.includes('api.mymemory.translated.net')) {
      return json({ responseStatus: 200, responseData: { translatedText: '机缘巧合；意外发现美好事物的运气' } });
    }
    if (url.includes('dict.youdao.com')) {
      return json({ ec: { word: [{ usphone: 'ˈserəndɪpəti', trs: [{ tr: [{ l: { i: 'n. 意外发现珍奇事物的本领' } }] }] }] } });
    }
    if (url.includes('baike.baidu.com')) {
      return json({ errno: 0, title: '测试', desc: '测试摘要' });
    }
    if (url.includes('chat/completions')) {
      return json({ choices: [{ message: { content: '{"brief":"AI 概述","translation":"AI 翻译"}' } }] });
    }
    return { status: 404, text: '{}', headers: {} };
  };
}

const baseRequest: LookupRequest = { text: 'serendipity', targetLang: 'zh-CN', sourceLang: 'auto' };

describe('lookup pipeline', () => {
  it('requires a non-empty selection', async () => {
    await expect(lookup({ http: mockNetwork() }, { ...baseRequest, text: '   ' })).rejects.toBeInstanceOf(LookupInputError);
  });

  it('combines online dictionary definitions, a concise summary and a translation', async () => {
    const result = await lookup({ http: mockNetwork(), now: () => 123, id: () => 'lookup_test' }, baseRequest);
    expect(result.id).toBe('lookup_test');
    expect(result.mode).toBe('term');
    expect(result.sourceLang).toBe('en');
    expect(result.targetLang).toBe('zh-CN');
    expect(result.summary).toBeTruthy();
    expect(result.summary!.length).toBeLessThanOrEqual(180);
    expect(result.translation).toContain('机缘巧合');
    expect(result.definitions.length).toBeGreaterThan(0);
    expect(result.definitions.some((item) => item.language === 'zh-CN')).toBe(true);
    expect(result.providers).toContain('MyMemory 翻译');
    expect(result.sources.length).toBeGreaterThan(0);
    expect(result.warnings).toEqual([]);
    expect(result.cached).toBe(false);
    expect(result.createdAt).toBe(123);
  });

  it('degrades gracefully when every online source is unavailable', async () => {
    const offline: HttpFn = async () => { throw new Error('offline'); };
    const result = await lookup(
      { http: offline },
      { text: 'agent', context: 'An AI agent uses tools and plans tasks with an LLM.', targetLang: 'zh-CN' },
    );
    expect(result.contextHit?.sense.domain).toBe('ai');
    expect(result.summary).toContain('智能体');
    expect(result.providers).toContain('语境词库');
    expect(result.warnings.join(' ')).not.toContain('网络词典与翻译服务暂不可用');
  });

  it('surfaces a warning when an unknown word cannot be resolved online', async () => {
    const offline: HttpFn = async () => { throw new Error('offline'); };
    const result = await lookup({ http: offline }, { text: 'quizzacious' });
    expect(result.summary).toBeUndefined();
    expect(result.translation).toBeUndefined();
    expect(result.warnings.join(' ')).toContain('在线翻译暂不可用');
  });

  it('uses the optional OpenAI-compatible AI enhancer when configured', async () => {
    const request: LookupRequest = {
      ...baseRequest,
      settings: {
        ai: { enabled: true, baseUrl: 'https://api.example.com/v1', apiKey: 'secret-key', model: 'test-model' },
      },
    };
    const result = await lookup({ http: mockNetwork() }, request);
    expect(result.aiEnhanced).toBe(true);
    expect(result.summary).toBe('AI 概述');
    expect(result.translation).toBe('AI 翻译');
    expect(result.providers).toContain('AI 语境增强');
  });

  it('reports but does not fail on a malformed AI response', async () => {
    const request: LookupRequest = {
      ...baseRequest,
      settings: {
        ai: { enabled: true, baseUrl: 'https://api.example.com/v1/chat/completions', apiKey: 'secret-key', model: 'test-model' },
      },
    };
    const result = await lookup(
      { http: mockNetwork((req) => (req.url.includes('chat/completions') ? json({ choices: [{ message: { content: 'not json' } }] }) : undefined)) },
      request,
    );
    expect(result.aiEnhanced).toBe(false);
    expect(result.warnings.join(' ')).toContain('AI 返回格式无法解析');
    expect(result.summary).toBeTruthy();
  });

  it('warns when AI is enabled but incomplete', async () => {
    const request: LookupRequest = {
      ...baseRequest,
      settings: { ai: { enabled: true, baseUrl: 'https://api.example.com', apiKey: '', model: '' } },
    };
    const result = await lookup({ http: mockNetwork() }, request);
    expect(result.warnings.join(' ')).toContain('API Key');
  });

  it('finds contextual terms in a passage and returns them without needing translation of the whole passage', async () => {
    const result = await lookup(
      { http: mockNetwork() },
      {
        text: 'An AI agent uses a prompt and a context window to reduce hallucination.',
        targetLang: 'zh-CN',
      },
    );
    expect(result.mode).toBe('passage');
    expect(result.lexiconMatches.length).toBeGreaterThan(0);
    expect(result.lexiconMatches[0].sense.domain).toBe('ai');
  });

  it('produces stable cache keys that change with target language, version, and AI credentials', () => {
    const base = lookupCacheKey(baseRequest, 'v1');
    expect(base).toBe(lookupCacheKey(baseRequest, 'v1'));
    expect(base).not.toBe(lookupCacheKey({ ...baseRequest, targetLang: 'ja' }, 'v1'));
    expect(base).not.toBe(lookupCacheKey(baseRequest, 'v2'));
    const withAi = (apiKey: string) =>
      lookupCacheKey(
        { ...baseRequest, settings: { ai: { enabled: true, baseUrl: 'https://api.example.com', apiKey, model: 'm' } } },
        'v1',
      );
    expect(withAi('a')).not.toBe(withAi('b'));
    expect(withAi('secret')).not.toContain('secret');
  });
});
