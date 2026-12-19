import { describe, expect, it } from 'vitest';
import { BUNDLED_LEXICON, validateLexiconPack } from '../../src/core/lexicon';
import {
  LEXICON_CHECK_KEY,
  LEXICON_PACK_KEY,
  checkLexiconUpdate,
  lastLexiconCheck,
  loadInstalledLexicon,
} from '../../src/core/lexiconStore';
import type { HttpFn, LexiconPack } from '../../src/core/types';

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
  removeItem(key: string): void {
    this.values.delete(key);
  }
}

const remotePack: LexiconPack = {
  schemaVersion: 1,
  version: '2026.12.2',
  updatedAt: '2026-12-19',
  entries: [
    {
      term: 'neondrip',
      brief: '霓虹高饱和的未来数字视觉风格。',
      trending: true,
      language: 'en',
      senses: [
        {
          domain: 'internet',
          label: '网络 · 视觉风格',
          meaning: '以霓虹渐变和高对比光影为特征的数字视觉风格。',
          keywords: ['视觉', 'neon', 'gradient'],
        },
      ],
    },
  ],
};

const okHttp = (pack: unknown, calls?: string[]): HttpFn => async (request) => {
  calls?.push(request.url);
  return { status: 200, text: typeof pack === 'string' ? pack : JSON.stringify(pack), headers: {} };
};

describe('lexicon store', () => {
  it('falls back to the bundled pack when local data is missing or corrupt', () => {
    const storage = new MemoryStorage();
    expect(loadInstalledLexicon(storage).remote).toBe(false);
    expect(loadInstalledLexicon(storage).pack).toBe(BUNDLED_LEXICON);
    storage.setItem(LEXICON_PACK_KEY, '{broken');
    expect(loadInstalledLexicon(storage).pack).toBe(BUNDLED_LEXICON);
    expect(lastLexiconCheck(storage)).toBeNull();
  });

  it('rejects non-HTTPS feeds before making a request', async () => {
    const calls: string[] = [];
    const outcome = await checkLexiconUpdate(okHttp(remotePack, calls), 'http://example.com/lexicon.json', new MemoryStorage());
    expect(outcome.status).toBe('error');
    expect(outcome.pack).toBe(BUNDLED_LEXICON);
    expect(calls).toEqual([]);
  });

  it('installs a newer remote overlay atomically and then reports up-to-date', async () => {
    const storage = new MemoryStorage();
    const now = () => 1_800_000_000_000;
    const feed = 'https://example.com/lexicon.json';
    const first = await checkLexiconUpdate(okHttp(remotePack), feed, storage, now);
    expect(first.status).toBe('updated');
    expect(first.remote).toBe(true);
    expect(first.pack.entries.some((entry) => entry.term === 'neondrip')).toBe(true);
    expect(first.pack.entries.length).toBe(BUNDLED_LEXICON.entries.length + 1);
    expect(storage.getItem(LEXICON_CHECK_KEY)).toBe(String(now()));
    expect(loadInstalledLexicon(storage).pack.entries.some((entry) => entry.term === 'neondrip')).toBe(true);
    expect(lastLexiconCheck(storage)).toBe(now());

    const second = await checkLexiconUpdate(okHttp(remotePack), feed, storage, now);
    expect(second.status).toBe('up-to-date');
    // The first installed pack is already merged with the bundle.
    expect(second.pack.entries.length).toBe(BUNDLED_LEXICON.entries.length + 1);
  });

  it('keeps the installed pack when a feed is invalid or the network fails', async () => {
    const storage = new MemoryStorage();
    const feed = 'https://example.com/lexicon.json';
    const installed = await checkLexiconUpdate(okHttp(remotePack), feed, storage);
    expect(installed.status).toBe('updated');
    const before = storage.getItem(LEXICON_PACK_KEY);
    const invalid = await checkLexiconUpdate(okHttp({ schemaVersion: 99 }), feed, storage);
    expect(invalid.status).toBe('error');
    expect(invalid.pack.entries.length).toBe(BUNDLED_LEXICON.entries.length + 1);
    expect(storage.getItem(LEXICON_PACK_KEY)).toBe(before);
    const offline = await checkLexiconUpdate(async () => { throw new Error('offline'); }, feed, storage);
    expect(offline.status).toBe('error');
    expect(offline.pack.entries.some((entry) => entry.term === 'neondrip')).toBe(true);
  });

  it('does not downgrade when the feed is older than the bundled pack', async () => {
    const older = { ...remotePack, version: '2020.01.1' };
    const outcome = await checkLexiconUpdate(okHttp(older), 'https://example.com/lexicon.json', new MemoryStorage());
    expect(outcome.status).toBe('up-to-date');
    expect(outcome.pack).toBe(BUNDLED_LEXICON);
  });

  it('the published feed is itself a valid lexicon pack', () => {
    const validation = validateLexiconPack(BUNDLED_LEXICON);
    expect(validation.ok).toBe(true);
  });
});
