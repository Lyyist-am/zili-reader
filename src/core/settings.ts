import { DEFAULT_TARGET_LANG } from './languages';
import type { Settings } from './types';

export const DEFAULT_LEXICON_FEED_URL =
  'https://raw.githubusercontent.com/Lyyist-am/zili-reader/main/lexicon/lexicon.json';

export const DEFAULT_SETTINGS: Settings = {
  targetLang: DEFAULT_TARGET_LANG,
  sourceLang: 'auto',
  shortcut: 'CommandOrControl+Shift+D',
  autoCopy: false,
  autoUpdateLexicon: true,
  lexiconFeedUrl: DEFAULT_LEXICON_FEED_URL,
  autoHideSeconds: 30,
  ai: {
    enabled: false,
    baseUrl: 'https://api.deepseek.com',
    apiKey: '',
    model: 'deepseek-chat',
  },
  onboardingDone: false,
};

export const SETTINGS_KEY = 'zili.settings.v1';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const memoryStore: KeyValueStorage = (() => {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
})();

export function getStorage(): KeyValueStorage {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    // Private mode / embedded WebViews may disable storage.
  }
  return memoryStore;
}

export function sanitizeSettings(raw: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
  const ai = (input.ai && typeof input.ai === 'object' ? input.ai : {}) as Partial<Settings['ai']>;
  return {
    ...base,
    targetLang: typeof input.targetLang === 'string' ? input.targetLang : base.targetLang,
    sourceLang: typeof input.sourceLang === 'string' ? input.sourceLang : base.sourceLang,
    shortcut: typeof input.shortcut === 'string' && input.shortcut.trim() ? input.shortcut.trim() : base.shortcut,
    autoCopy: typeof input.autoCopy === 'boolean' ? input.autoCopy : base.autoCopy,
    autoUpdateLexicon: typeof input.autoUpdateLexicon === 'boolean' ? input.autoUpdateLexicon : base.autoUpdateLexicon,
    lexiconFeedUrl:
      typeof input.lexiconFeedUrl === 'string' && input.lexiconFeedUrl.trim()
        ? input.lexiconFeedUrl.trim()
        : base.lexiconFeedUrl,
    autoHideSeconds:
      typeof input.autoHideSeconds === 'number' && Number.isFinite(input.autoHideSeconds)
        ? Math.max(8, Math.min(120, Math.round(input.autoHideSeconds)))
        : base.autoHideSeconds,
    ai: {
      enabled: typeof ai.enabled === 'boolean' ? ai.enabled : base.ai.enabled,
      baseUrl: typeof ai.baseUrl === 'string' && ai.baseUrl.trim() ? ai.baseUrl.trim() : base.ai.baseUrl,
      apiKey: typeof ai.apiKey === 'string' ? ai.apiKey : base.ai.apiKey,
      model: typeof ai.model === 'string' && ai.model.trim() ? ai.model.trim() : base.ai.model,
    },
    onboardingDone: typeof input.onboardingDone === 'boolean' ? input.onboardingDone : base.onboardingDone,
  };
}

export function loadSettings(storage: KeyValueStorage = getStorage()): Settings {
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return structuredCloneSafe(DEFAULT_SETTINGS);
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return structuredCloneSafe(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings: Settings, storage: KeyValueStorage = getStorage()): Settings {
  const clean = sanitizeSettings(settings);
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(clean));
  } catch {
    // Keep working in memory even when storage is unavailable.
  }
  return clean;
}

function structuredCloneSafe(settings: Settings): Settings {
  return {
    ...settings,
    ai: { ...settings.ai },
  };
}

/** Format an Electron accelerator for people on Windows/Linux. */
export function formatShortcut(accelerator: string, platform = 'win32'): string {
  const mac = platform === 'darwin';
  const names: Record<string, string> = {
    CommandOrControl: mac ? '⌘' : 'Ctrl',
    Control: mac ? '⌃' : 'Ctrl',
    Ctrl: mac ? '⌃' : 'Ctrl',
    Command: mac ? '⌘' : 'Win',
    Cmd: mac ? '⌘' : 'Win',
    Alt: mac ? '⌥' : 'Alt',
    Option: mac ? '⌥' : 'Alt',
    Shift: mac ? '⇧' : 'Shift',
    Super: mac ? '⌘' : 'Win',
    Meta: mac ? '⌘' : 'Win',
    Space: 'Space',
  };
  return accelerator
    .split('+')
    .map((part) => names[part] ?? part)
    .join(mac ? ' ' : ' + ');
}
