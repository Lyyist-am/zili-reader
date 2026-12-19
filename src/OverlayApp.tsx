import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, MousePointer2, PanelTop, X } from 'lucide-react';
import { ResultPanel, type LookupStatus } from './components/ResultPanel';
import { getStorage, loadSettings, formatShortcut } from './core/settings';
import { languageZhName } from './core/languages';
import { lookup } from './core/lookup';
import { loadInstalledLexicon } from './core/lexiconStore';
import type { DesktopLookupPayload, LexiconPack, LookupResult, Settings } from './core/types';
import {
  desktopBridge,
  getPendingOverlayPayload,
  openMainWindow,
  platformHttp,
  readSettings,
} from './platform/bridge';

const MAX_TEXT = 2400;
const MAX_CONTEXT = 6000;

function cleanText(value: string | undefined, max: number): string {
  return (value ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim().slice(0, max);
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return '查询暂时没有回应，请稍后再试。';
}

export interface OverlayAppProps {
  /** Launch payload used when the native mobile shell opens this view in a modal layer. */
  initialPayload?: DesktopLookupPayload | null;
  nativeMode?: boolean;
  onClose?: () => void;
}

export default function OverlayApp({ initialPayload = null, nativeMode = false, onClose }: OverlayAppProps = {}) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [status, setStatus] = useState<LookupStatus>('idle');
  const [result, setResult] = useState<LookupResult | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const [query, setQuery] = useState('');
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [timerPaused, setTimerPaused] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const bodyInnerRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef(0);
  const lastPayloadRef = useRef<DesktopLookupPayload | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const lexiconRef = useRef<LexiconPack>(loadInstalledLexicon().pack);

  const showToast = useCallback((text: string) => {
    setToast({ id: Date.now(), text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const runLookup = useCallback(async (payload: DesktopLookupPayload, force = false) => {
    const text = cleanText(payload.text, MAX_TEXT);
    const context = cleanText(payload.context, MAX_CONTEXT);
    if (!text) {
      setStatus('error');
      setResult(null);
      setQuery('');
      setError('没有读取到选中的文字。请先在任意应用中选中一段文字，再按快捷键。');
      return;
    }
    lastPayloadRef.current = payload;
    const requestId = ++requestIdRef.current;
    setQuery(text);
    setError(undefined);
    setResult(null);
    setStatus('loading');

    let currentSettings = settingsRef.current;
    try {
      currentSettings = await readSettings();
      if (requestId !== requestIdRef.current) return;
      settingsRef.current = currentSettings;
      setSettings(currentSettings);
    } catch {
      // Use the last known settings.
    }

    try {
      const currentLexicon = loadInstalledLexicon().pack;
      lexiconRef.current = currentLexicon;
      const response = await lookup(
        { http: platformHttp, lexicon: currentLexicon },
        {
          text,
          context: context || undefined,
          targetLang: currentSettings.targetLang,
          sourceLang: 'auto',
          settings: { ai: currentSettings.ai },
          bypassCache: force,
        },
      );
      if (requestId !== requestIdRef.current) return;
      setResult(response);
      setStatus('success');
    } catch (lookupError) {
      if (requestId !== requestIdRef.current) return;
      setResult(null);
      setError(messageOf(lookupError));
      setStatus('error');
    }
  }, []);

  // Register the IPC listener before announcing that the overlay is ready.
  useEffect(() => {
    const bridge = desktopBridge();
    let alive = true;
    void (async () => {
      try {
        const loaded = await readSettings();
        if (alive) {
          settingsRef.current = loaded;
          setSettings(loaded);
        }
      } catch {
        // ignore
      }
      lexiconRef.current = loadInstalledLexicon().pack;
    })();

    const unsubscribe = bridge?.onLookup((payload) => {
      void runLookup(payload);
    });

    if (nativeMode) {
      if (initialPayload) void runLookup(initialPayload);
    } else if (!bridge) {
      void getPendingOverlayPayload().then((payload) => {
        if (alive && payload) void runLookup(payload);
      });
    } else {
      // Wait one frame so the first paint and listener are both in place.
      requestAnimationFrame(() => {
        if (alive) bridge.overlayReady();
      });
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.includes('zili.')) {
        lexiconRef.current = loadInstalledLexicon().pack;
        void readSettings().then((loaded) => {
          if (!alive) return;
          settingsRef.current = loaded;
          setSettings(loaded);
        });
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        desktopBridge()?.hideOverlay();
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      alive = false;
      unsubscribe?.();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('keydown', onKeyDown);
    };
    // Mount-only: the native host opens a fresh overlay for each lookup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runLookup]);

  // Keep the frameless window as tall as its content, up to the main-process cap.
  // The shell itself is always 100vh tall so a taller result scrolls inside the
  // body; we therefore measure the unpinned top bar + content + footer instead.
  useEffect(() => {
    const root = rootRef.current;
    const bodyInner = bodyInnerRef.current;
    const bridge = desktopBridge();
    if (!root || !bodyInner || !bridge) return;
    const topbar = root.querySelector<HTMLElement>('.overlay-topbar');
    const footer = root.querySelector<HTMLElement>('.overlay-footer');
    let frame = 0;
    const report = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const height = Math.ceil(
          (topbar?.offsetHeight ?? 0) + bodyInner.scrollHeight + (footer?.offsetHeight ?? 0) + 2,
        );
        if (height > 0) bridge.setOverlayHeight(height);
      });
    };
    const observer = new ResizeObserver(report);
    observer.observe(root);
    observer.observe(bodyInner);
    if (topbar) observer.observe(topbar);
    if (footer) observer.observe(footer);
    report();
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  // Auto-hide after a successful lookup, unless the pointer or keyboard focus is inside.
  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge || status === 'loading' || status === 'idle' || timerPaused) return;
    const seconds = Math.min(600, Math.max(4, settings.autoHideSeconds));
    const timer = window.setTimeout(() => bridge.hideOverlay(), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [status, result, settings.autoHideSeconds, timerPaused, query]);

  const closeOverlay = () => {
    if (nativeMode) onClose?.();
    else desktopBridge()?.hideOverlay();
  };

  const openReader = () => {
    if (nativeMode) {
      onClose?.();
      return;
    }
    openMainWindow('reader');
    closeOverlay();
  };

  const retry = () => {
    if (lastPayloadRef.current) void runLookup(lastPayloadRef.current, true);
  };

  const inspectTerm = (term: string, context?: string) => {
    void runLookup({ text: term, context: context || query });
  };

  return (
    <div
      className={`overlay-shell ${nativeMode ? 'native-mode' : ''}`}
      ref={rootRef}
      role="dialog"
      aria-label="字里划词查询"
      onPointerEnter={() => setTimerPaused(true)}
      onPointerLeave={() => setTimerPaused(false)}
      onFocusCapture={() => setTimerPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTimerPaused(false);
      }}
    >
      <header className="overlay-topbar">
        <div className="overlay-drag-region">
          <span className="overlay-brand">
            <span className="overlay-brand-mark">字</span>
            字里 · 划词浮窗
          </span>
          {status !== 'idle' && settings.targetLang && (
            <span className="overlay-mode-badge">译为{languageZhName(settings.targetLang)}</span>
          )}
          {!nativeMode && <span className="overlay-drag-hint">按住此处拖动</span>}
        </div>
        <div className="overlay-top-actions">
          {!nativeMode && (
            <button type="button" className="icon-btn" onClick={openReader} title="打开字里主窗口" aria-label="打开字里主窗口">
              <PanelTop size={15} />
            </button>
          )}
          <button type="button" className="icon-btn" onClick={closeOverlay} title="收起浮窗（Esc）" aria-label="收起浮窗">
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="overlay-body">
        <div className="overlay-body-inner" ref={bodyInnerRef}>
          {status === 'idle' ? (
            <div className="overlay-waiting">
              <span className="overlay-waiting-art" aria-hidden="true">
                <MousePointer2 size={23} />
              </span>
              <h2>{nativeMode ? '发送文字，唤出字里。' : '选中文字，唤出字里。'}</h2>
              {nativeMode ? (
                <p>在阅读页长按选词，或从其他应用用「分享」/「字里划词」发送文字，释义与翻译会显示在这里。</p>
              ) : (
                <p>
                  在任意软件里拖选词句，按下 <kbd>{formatShortcut(settings.shortcut)}</kbd>
                  ，语境释义与翻译会出现在这里。
                </p>
              )}
            </div>
          ) : (
            <ResultPanel
              status={status}
              result={result}
              error={error}
              query={query}
              variant="overlay"
              onRetry={retry}
              onInspectTerm={inspectTerm}
              onToast={showToast}
            />
          )}
        </div>
      </div>

      <footer className="overlay-footer">
        {nativeMode ? (
          <>
            <span>
              <MousePointer2 size={11} />
              不遮挡原文 · 独立浮层
            </span>
            <span>
              <ExternalLink size={11} />
              点击右上角关闭
            </span>
          </>
        ) : (
          <>
            <span>
              <MousePointer2 size={11} />
              空白处可拖动
            </span>
            <span>
              <ExternalLink size={11} />
              Esc 收起 · 移入浮窗暂停倒计时
            </span>
          </>
        )}
      </footer>

      {toast && (
        <div className="overlay-toast" key={toast.id} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}
