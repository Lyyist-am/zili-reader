import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Database,
  Feather,
  Settings2,
  Sparkles,
} from 'lucide-react';
import { Reader } from './components/Reader';
import { LexiconView, type LexiconUpdateMessage } from './components/LexiconView';
import { SettingsView } from './components/SettingsView';
import OverlayApp from './OverlayApp';
import { defaultLookupCache } from './core/cache';
import { languageZhName } from './core/languages';
import {
  LEXICON_CHECK_INTERVAL_MS,
  checkLexiconUpdate,
  lastLexiconCheck,
  loadInstalledLexicon,
  type InstalledLexicon,
} from './core/lexiconStore';
import { getStorage, loadSettings, sanitizeSettings } from './core/settings';
import type { DesktopBridgeWindow, DesktopLookupPayload, Settings } from './core/types';
import {
  getRuntimeVersion,
  isNativeMobile,
  openExternal,
  overlayNativePlugin,
  persistSettings,
  platformHttp,
  readSettings,
  resolveMobileLaunchUrl,
} from './platform/bridge';

type Tab = 'reader' | 'lexicon' | 'settings';

const TABS: Array<{ id: Tab; label: string; icon: typeof BookOpen }> = [
  { id: 'reader', label: '阅读', icon: BookOpen },
  { id: 'lexicon', label: '词库', icon: Database },
  { id: 'settings', label: '设置', icon: Settings2 },
];

function readInitialTab(): Tab {
  try {
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (tab === 'reader' || tab === 'lexicon' || tab === 'settings') return tab;
  } catch {
    // ignore malformed URLs
  }
  return 'reader';
}

function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark" aria-hidden="true">
        字
        <i />
      </span>
      <span className="brand-words">
        <b>字里</b>
        <small>ZILI READER</small>
      </span>
    </span>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>(readInitialTab);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [installedLexicon, setInstalledLexicon] = useState<InstalledLexicon>(() => loadInstalledLexicon());
  const [updating, setUpdating] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<LexiconUpdateMessage | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(() => lastLexiconCheck());
  const [version, setVersion] = useState('0.1.0');
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [externalLookup, setExternalLookup] = useState<DesktopLookupPayload | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const updatingRef = useRef(false);
  const activeCheckRef = useRef<Promise<void> | null>(null);
  const pendingCheckRef = useRef<'manual' | 'auto' | 'scheduled' | null>(null);

  const showToast = useCallback((text: string) => {
    setToast({ id: Date.now(), text });
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const loaded = await readSettings();
        if (alive) setSettings(loaded);
      } catch {
        // The local fallback already loaded synchronously above.
      }
      try {
        const runtimeVersion = await getRuntimeVersion();
        if (alive && runtimeVersion) setVersion(runtimeVersion);
      } catch {
        // keep default version label
      }
      try {
        setInstalledLexicon(loadInstalledLexicon());
      } catch {
        // keep bundled lexicon
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [tab]);

  // Native mobile shells can hand us a lookup from a long-press selection, the
  // Android text-selection menu, Android share sheet, or a zili://lookup link.
  // The result opens in a dedicated overlay layer so the reading text stays put.
  useEffect(() => {
    if (!isNativeMobile()) return;
    let alive = true;
    let selectionHandle: { remove: () => Promise<void> } | undefined;
    let urlHandle: { remove: () => Promise<void> } | undefined;
    const openPayload = (payload: { text?: string; context?: string } | null | undefined) => {
      if (!alive || !payload?.text?.trim()) return;
      setExternalLookup({
        text: payload.text!.trim().slice(0, 2400),
        context: payload.context?.trim().slice(0, 6000) || undefined,
      });
    };
    const parseUrl = (raw: string | undefined | null) => {
      if (!raw) return;
      try {
        const url = new URL(raw);
        const text = url.searchParams.get('text');
        if (text) openPayload({ text, context: url.searchParams.get('context') ?? undefined });
      } catch {
        // Ignore malformed deep links.
      }
    };

    parseUrl(window.location.href);
    void resolveMobileLaunchUrl().then(openPayload).catch(() => undefined);
    const plugin = overlayNativePlugin();
    if (plugin) {
      void plugin.addListener('selection', openPayload)
        .then((handle) => {
          if (alive) selectionHandle = handle;
          else void handle.remove();
        })
        .catch(() => undefined);
    }
    void import('@capacitor/app')
      .then(({ App }) => App.addListener('appUrlOpen', (event) => parseUrl(event.url)))
      .then((handle) => {
        if (alive) urlHandle = handle;
        else void handle.remove();
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      void selectionHandle?.remove();
      void urlHandle?.remove();
    };
  }, []);

  // While the native lookup layer is open, Android's hardware back closes the
  // layer instead of leaving the app. The listener is removed afterwards so the
  // platform's normal back behavior resumes on the reading screen.
  useEffect(() => {
    if (!externalLookup || !isNativeMobile()) return;
    let alive = true;
    let backHandle: { remove: () => Promise<void> } | undefined;
    void import('@capacitor/app')
      .then(({ App }) => App.addListener('backButton', () => setExternalLookup(null)))
      .then((handle) => {
        if (alive) backHandle = handle;
        else void handle.remove();
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      void backHandle?.remove();
    };
  }, [externalLookup]);

  // The tray menu and the floating overlay can ask the main window to switch tabs.
  useEffect(() => {
    const bridge = (window as DesktopBridgeWindow).ziliDesktop;
    if (!bridge?.onNavigate) return;
    return bridge.onNavigate((next) => {
      if (next === 'reader' || next === 'lexicon' || next === 'settings') setTab(next);
    });
  }, []);

  const runLexiconCheck = useCallback(async (mode: 'manual' | 'auto' | 'scheduled'): Promise<void> => {
    const current = settingsRef.current;
    if (mode !== 'manual') {
      if (!current.autoUpdateLexicon) return;
      if (mode === 'scheduled') {
        const last = lastLexiconCheck();
        if (last && Date.now() - last < LEXICON_CHECK_INTERVAL_MS) return;
      }
    }
    if (updatingRef.current) {
      // Do not drop a check requested while another feed is still in flight.
      // This is the normal path when the user saves a new feed right after
      // startup: the startup check may still be waiting on the old address.
      if (mode === 'manual' || pendingCheckRef.current !== 'manual') pendingCheckRef.current = mode;
      if (activeCheckRef.current) await activeCheckRef.current;
      return;
    }
    const task = (async () => {
      let nextMode: 'manual' | 'auto' | 'scheduled' | null = mode;
      while (nextMode) {
        const activeMode = nextMode;
        nextMode = null;
        if (activeMode !== 'manual' && !settingsRef.current.autoUpdateLexicon) continue;
        updatingRef.current = true;
        setUpdating(true);
        if (activeMode === 'manual') setUpdateMessage(null);
        try {
          // Read the address only when the request starts. A queued check must
          // use the latest saved value, not the one that was current when it
          // was first requested.
          const outcome = await checkLexiconUpdate(
            platformHttp,
            settingsRef.current.lexiconFeedUrl,
            getStorage(),
          );
          setInstalledLexicon({ pack: outcome.pack, remote: outcome.remote });
          setLastCheckedAt(outcome.checkedAt);
          if (activeMode === 'manual') {
            setUpdateMessage({
              tone: outcome.status === 'updated' ? 'ok' : outcome.status === 'up-to-date' ? 'info' : 'warn',
              text: outcome.message,
            });
          } else if (outcome.status === 'updated') {
            setUpdateMessage({ tone: 'ok', text: `自动更新：${outcome.message}` });
          } else if (outcome.status === 'error') {
            setUpdateMessage({ tone: 'warn', text: outcome.message });
          }
        } catch (error) {
          if (activeMode === 'manual') {
            setUpdateMessage({
              tone: 'error',
              text: `词库更新失败：${error instanceof Error ? error.message : '未知错误'}`,
            });
          }
        } finally {
          updatingRef.current = false;
          setUpdating(false);
        }
        nextMode = pendingCheckRef.current;
        pendingCheckRef.current = null;
      }
    })();
    activeCheckRef.current = task;
    try {
      await task;
    } finally {
      activeCheckRef.current = null;
    }
  }, []);

  // Automatic update on startup and whenever auto-update/feed settings change.
  useEffect(() => {
    if (settings.autoUpdateLexicon) void runLexiconCheck('auto');
  }, [settings.autoUpdateLexicon, settings.lexiconFeedUrl, runLexiconCheck]);

  // Periodic check while the app stays open.
  useEffect(() => {
    const timer = window.setInterval(() => {
      void runLexiconCheck('scheduled');
    }, 30 * 60 * 1000);
    const onOnline = () => {
      void runLexiconCheck('scheduled');
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [runLexiconCheck]);

  const handleSaveSettings = useCallback(async (next: Settings): Promise<{ ok: boolean; error?: string }> => {
    try {
      const result = await persistSettings(next);
      setSettings(result.settings);
      if (result.shortcutError) {
        return { ok: false, error: `设置已保存，但快捷键没有注册成功：${result.shortcutError}` };
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : '保存失败，请稍后再试' };
    }
  }, []);

  const handleTargetLangChange = useCallback(
    async (code: string) => {
      if (code === settingsRef.current.targetLang) return;
      const next = sanitizeSettings({ ...settingsRef.current, targetLang: code });
      setSettings(next);
      const result = await persistSettings(next);
      setSettings(result.settings);
      showToast(`翻译目标已切换为 ${languageZhName(result.settings.targetLang)}`);
    },
    [showToast],
  );

  const handleClearCache = useCallback(() => {
    defaultLookupCache.clear();
  }, []);

  const handleCheckUpdate = useCallback(() => {
    void runLexiconCheck('manual');
  }, [runLexiconCheck]);

  const openSettings = useCallback(() => setTab('settings'), []);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <button type="button" className="brand-button" onClick={() => setTab('reader')} aria-label="字里首页">
            <Brand />
          </button>

          <nav className="desktop-nav" aria-label="主导航">
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  type="button"
                  key={item.id}
                  className={`nav-tab ${tab === item.id ? 'active' : ''}`}
                  aria-current={tab === item.id ? 'page' : undefined}
                  onClick={() => setTab(item.id)}
                >
                  <Icon size={15} />
                  {item.label}
                  {item.id === 'lexicon' && <span className="nav-count">{installedLexicon.pack.entries.length}</span>}
                </button>
              );
            })}
          </nav>

          <div className="topbar-right">
            <button
              type="button"
              className="lexicon-pill"
              onClick={() => setTab('lexicon')}
              title={`语境词库 ${installedLexicon.pack.version}`}
            >
              <span className="live-dot" />
              <span className="pill-label">语境词库</span>
              <span className="pill-version">{installedLexicon.pack.version}</span>
            </button>
            <span className="version-tag">v{version}</span>
          </div>
        </div>
      </header>

      <main className="app-main">
        <div className="tab-panel" hidden={tab !== 'reader'}>
          <Reader
            settings={settings}
            lexicon={installedLexicon.pack}
            onTargetLangChange={(code) => void handleTargetLangChange(code)}
            onToast={showToast}
          />
        </div>
        <div className="tab-panel" hidden={tab !== 'lexicon'}>
          <LexiconView
            lexicon={installedLexicon}
            settings={settings}
            updating={updating}
            updateMessage={updateMessage}
            lastCheckedAt={lastCheckedAt}
            onCheckUpdate={handleCheckUpdate}
            onOpenSettings={openSettings}
            onToast={showToast}
          />
        </div>
        <div className="tab-panel" hidden={tab !== 'settings'}>
          <SettingsView
            settings={settings}
            updating={updating}
            updateMessage={updateMessage}
            lastCheckedAt={lastCheckedAt}
            onSave={handleSaveSettings}
            onCheckUpdate={handleCheckUpdate}
            onClearCache={handleClearCache}
            onToast={showToast}
          />
        </div>
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <span className="footer-brand">
            <Feather size={14} />
            字里 ZILI · 把语境还给词语
          </span>
          <span className="footer-meta">
            Windows · Linux · Android · iOS
            <i />
            MIT License
            <button
              type="button"
              onClick={() => openExternal('https://github.com/Lyyist-am/zili-reader')}
            >
              GitHub
            </button>
          </span>
        </div>
      </footer>

      <nav className="mobile-tabbar" aria-label="底部导航">
        {TABS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              type="button"
              key={item.id}
              className={tab === item.id ? 'active' : ''}
              aria-current={tab === item.id ? 'page' : undefined}
              onClick={() => setTab(item.id)}
            >
              <Icon size={19} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {toast && (
        <div className="toast-host" key={toast.id} role="status" aria-live="polite">
          <span className="toast-icon">
            {toast.text.includes('失败') || toast.text.includes('没有') || toast.text.includes('先') ? (
              <Sparkles size={14} />
            ) : (
              <Check size={14} />
            )}
          </span>
          <span>{toast.text}</span>
        </div>
      )}

      {externalLookup && (
        <div
          className="native-lookup-layer"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setExternalLookup(null);
          }}
        >
          <OverlayApp
            initialPayload={externalLookup}
            nativeMode
            onClose={() => setExternalLookup(null)}
          />
        </div>
      )}
    </div>
  );
}
