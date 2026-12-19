import { getStorage, type KeyValueStorage } from './settings';
import {
  BUNDLED_LEXICON,
  compareVersions,
  mergeLexiconPacks,
  validateLexiconPack,
} from './lexicon';
import type { HttpFn, LexiconPack } from './types';

export const LEXICON_PACK_KEY = 'zili.lexicon.pack.v1';
export const LEXICON_CHECK_KEY = 'zili.lexicon.last-check.v1';
export const LEXICON_LAST_ERROR_KEY = 'zili.lexicon.last-error.v1';

export interface InstalledLexicon {
  pack: LexiconPack;
  remote: boolean;
}

/** Load the remote overlay saved last time and combine it with the app's bundled base pack. */
export function loadInstalledLexicon(storage: KeyValueStorage = getStorage()): InstalledLexicon {
  try {
    const raw = storage.getItem(LEXICON_PACK_KEY);
    if (!raw) return { pack: BUNDLED_LEXICON, remote: false };
    const parsed = validateLexiconPack(JSON.parse(raw));
    if (!parsed.ok) return { pack: BUNDLED_LEXICON, remote: false };
    return { pack: mergeLexiconPacks(BUNDLED_LEXICON, parsed.pack), remote: true };
  } catch {
    return { pack: BUNDLED_LEXICON, remote: false };
  }
}

export function lastLexiconCheck(storage: KeyValueStorage = getStorage()): number | null {
  try {
    const value = Number(storage.getItem(LEXICON_CHECK_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export interface LexiconUpdateOutcome {
  status: 'updated' | 'up-to-date' | 'error';
  pack: LexiconPack;
  message: string;
  remote: boolean;
  checkedAt: number;
}

/**
 * Fetch the published lexicon feed and install it atomically when it is newer.
 * A failed validation or network request leaves the installed pack untouched.
 */
export async function checkLexiconUpdate(
  http: HttpFn,
  feedUrl: string,
  storage: KeyValueStorage = getStorage(),
  now: () => number = Date.now,
): Promise<LexiconUpdateOutcome> {
  const checkedAt = now();
  const installed = loadInstalledLexicon(storage);
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(feedUrl);
  } catch {
    return { status: 'error', pack: installed.pack, remote: installed.remote, checkedAt, message: '词库订阅地址不是有效的 URL' };
  }
  if (parsedUrl.protocol !== 'https:' && !(parsedUrl.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(parsedUrl.hostname))) {
    return { status: 'error', pack: installed.pack, remote: installed.remote, checkedAt, message: '词库订阅地址必须使用 HTTPS' };
  }
  try {
    const response = await http({
      url: feedUrl,
      method: 'GET',
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      timeoutMs: 12000,
    });
    if (response.status === 304) {
      safeSet(storage, LEXICON_CHECK_KEY, String(checkedAt));
      return { status: 'up-to-date', pack: installed.pack, remote: installed.remote, checkedAt, message: '词库已是最新版本' };
    }
    if (response.status < 200 || response.status >= 300) {
      return {
        status: 'error',
        pack: installed.pack,
        remote: installed.remote,
        checkedAt,
        message: `更新服务返回 HTTP ${response.status}，继续使用已安装词库`,
      };
    }
    let raw: unknown;
    try {
      raw = JSON.parse(response.text);
    } catch {
      return { status: 'error', pack: installed.pack, remote: installed.remote, checkedAt, message: '订阅内容不是有效的 JSON，已保留当前词库' };
    }
    const validated = validateLexiconPack(raw);
    if (!validated.ok) {
      return { status: 'error', pack: installed.pack, remote: installed.remote, checkedAt, message: `订阅校验失败（${validated.error}），已保留当前词库` };
    }
    const incoming = validated.pack;
    const newerVersion = compareVersions(incoming.version, installed.pack.version) > 0;
    const sameVersionNewerDate =
      compareVersions(incoming.version, installed.pack.version) === 0 && incoming.updatedAt > installed.pack.updatedAt;
    if (!newerVersion && !sameVersionNewerDate) {
      safeSet(storage, LEXICON_CHECK_KEY, String(checkedAt));
      safeSet(storage, LEXICON_LAST_ERROR_KEY, '');
      return { status: 'up-to-date', pack: installed.pack, remote: installed.remote, checkedAt, message: '词库已是最新版本' };
    }
    const previousEntries = installed.pack.entries.length;
    const merged = mergeLexiconPacks(BUNDLED_LEXICON, incoming);
    const added = merged.entries.length - previousEntries;
    safeSet(storage, LEXICON_PACK_KEY, JSON.stringify(incoming));
    safeSet(storage, LEXICON_CHECK_KEY, String(checkedAt));
    safeSet(storage, LEXICON_LAST_ERROR_KEY, '');
    return {
      status: 'updated',
      pack: merged,
      remote: true,
      checkedAt,
      message: added > 0 ? `已更新到 ${incoming.version}，新增 ${added} 个词条` : `已更新到 ${incoming.version}，词条释义已刷新`,
    };
  } catch (error) {
    safeSet(storage, LEXICON_CHECK_KEY, String(checkedAt));
    return {
      status: 'error',
      pack: installed.pack,
      remote: installed.remote,
      checkedAt,
      message: `词库更新失败：${error instanceof Error ? error.message : '网络不可用'}，已保留当前版本`,
    };
  }
}

function safeSet(storage: KeyValueStorage, key: string, value: string): void {
  try {
    if (value) storage.setItem(key, value);
    else storage.removeItem(key);
  } catch {
    // Ignore quota / storage failures; the current session still has its in-memory pack.
  }
}

export const LEXICON_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
