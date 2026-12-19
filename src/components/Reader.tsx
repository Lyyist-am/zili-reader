import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ClipboardPaste,
  FilePenLine,
  Globe2,
  Plus,
  ScanText,
  Sparkles,
  X,
} from 'lucide-react';
import { ARTICLES, type Article, type ArticleBlock } from '../data/articles';
import { defaultLookupCache } from '../core/cache';
import { LANGUAGES, languageZhName } from '../core/languages';
import { lookup, lookupCacheKey } from '../core/lookup';
import { isNativeMobile, copyText, platformHttp, readClipboardText } from '../platform/bridge';
import { normalizeSelection } from '../core/text';
import type {
  LexiconPack,
  LookupRequest,
  LookupResult,
  Settings,
} from '../core/types';
import { ResultPanel, type LookupStatus } from './ResultPanel';

interface ReaderProps {
  settings: Settings;
  lexicon: LexiconPack;
  onTargetLangChange: (code: string) => void;
  onToast: (message: string) => void;
}

interface SelectionState {
  text: string;
  context: string;
  blockIndex: number;
}

type ReaderMode = 'library' | 'custom';

const MAX_SELECTION_CHARS = 2400;

function parseCustomBlocks(raw: string): ArticleBlock[] {
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.map((line) => {
    if (/^#{1,3}\s+/.test(line)) return { kind: 'h2', text: line.replace(/^#{1,3}\s+/, '') };
    if (/^>\s?/.test(line)) return { kind: 'quote', text: line.replace(/^>\s?/, '') };
    return { kind: 'p', text: line };
  });
}

function extractSelection(container: HTMLElement): { selection?: SelectionState; tooLong?: boolean } {
  const current = window.getSelection();
  if (!current || current.isCollapsed || current.rangeCount === 0) return {};
  const range = current.getRangeAt(0);
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) return {};
  const text = normalizeSelection(current.toString());
  if (!text) return {};
  if (text.length > MAX_SELECTION_CHARS) return { tooLong: true };
  const startElement =
    range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.parentElement
      : (range.startContainer as HTMLElement);
  const block = startElement?.closest<HTMLElement>('[data-block-index]');
  if (!block || !container.contains(block)) return {};
  const index = Number(block.dataset.blockIndex);
  if (!Number.isInteger(index) || index < 0) return {};
  const context = normalizeSelection(block.dataset.blockText || block.innerText || '');
  return { selection: { text, context, blockIndex: index } };
}

function ReaderHero() {
  return (
    <section className="reader-hero" aria-label="字里介绍">
      <div className="hero-grid" aria-hidden="true" />
      <div className="hero-copy">
        <span className="hero-kicker">
          <Sparkles size={13} />
          字里 · 把语境还给词语
        </span>
        <h1>
          读懂此刻，
          <span>不打扰这一页。</span>
        </h1>
        <p>划选任意词句，语境释义与多语翻译，就在旁边的空白处出现。</p>
      </div>
      <div className="hero-specimen" aria-hidden="true">
        <div className="specimen-ghost">译</div>
        <div className="specimen-card">
          <div className="specimen-top">
            <span>语境样本</span>
            <span>CONTEXT · 01</span>
          </div>
          <div className="specimen-word">
            agent <span>/ˈeɪdʒənt/</span>
          </div>
          <div className="specimen-senses">
            <span className="active">AI · 智能体</span>
            <span>房产 · 经纪人</span>
            <span>化学 · 试剂</span>
          </div>
          <p>能感知环境、调用工具并完成目标的软件实体。</p>
          <div className="specimen-footer">
            <span className="specimen-dot" />
            <span>语境已识别</span>
            <i />
            <span>译为 简体中文</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function ArticleTabs({
  mode,
  activeId,
  onSelectArticle,
  onSelectCustom,
}: {
  mode: ReaderMode;
  activeId: string;
  onSelectArticle: (article: Article) => void;
  onSelectCustom: () => void;
}) {
  return (
    <div className="article-tabs" role="tablist" aria-label="阅读材料">
      {ARTICLES.map((article) => (
        <button
          key={article.id}
          type="button"
          role="tab"
          aria-selected={mode === 'library' && activeId === article.id}
          className={`article-tab accent-${article.accent} ${
            mode === 'library' && activeId === article.id ? 'active' : ''
          }`}
          onClick={() => onSelectArticle(article)}
          title={article.title}
        >
          <span className="tab-accent-bar" />
          <span className="tab-tag">{article.tag}</span>
          <span className="tab-title">{article.title}</span>
        </button>
      ))}
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'custom'}
        className={`article-tab custom-tab ${mode === 'custom' ? 'active' : ''}`}
        onClick={onSelectCustom}
      >
        <span className="tab-custom-icon">
          <Plus size={15} />
        </span>
        <span className="tab-title">粘贴自己的文本</span>
      </button>
    </div>
  );
}

export function Reader({ settings, lexicon, onTargetLangChange, onToast }: ReaderProps) {
  const [mode, setMode] = useState<ReaderMode>('library');
  const [activeArticleId, setActiveArticleId] = useState(ARTICLES[0].id);
  const [customTitle, setCustomTitle] = useState('');
  const [customDraft, setCustomDraft] = useState('');
  const [customBlocks, setCustomBlocks] = useState<ArticleBlock[]>([]);
  const [customEditing, setCustomEditing] = useState(false);
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [status, setStatus] = useState<LookupStatus>('idle');
  const [result, setResult] = useState<LookupResult | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);

  const articleRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const lexiconRef = useRef(lexicon);
  lexiconRef.current = lexicon;
  const selectionRef = useRef<SelectionState | null>(null);
  const lastSelectionKeyRef = useRef('');
  const requestIdRef = useRef(0);
  const lookupCacheRef = useRef(defaultLookupCache);

  const article = ARTICLES.find((item) => item.id === activeArticleId) ?? ARTICLES[0];
  const isCustom = mode === 'custom';
  const blocks = isCustom ? customBlocks : article.blocks;
  const docTitle = isCustom ? customTitle.trim() || '我的阅读材料' : article.title;
  const docDeck = isCustom ? '这是你的阅读页。划选任意词句，语境释义和译文会出现在段落旁。' : article.deck;
  const docTag = isCustom ? '我的文本' : article.tag;
  const docSource = isCustom ? '由你粘贴 · 仅保存在本机' : article.source;
  const docLang = isCustom ? '' : article.lang;
  const docMinutes = isCustom
    ? Math.max(1, Math.round(customBlocks.reduce((sum, block) => sum + block.text.length, 0) / 320))
    : article.minutes;
  const accent = isCustom ? 'blue' : article.accent;
  const editingCustom = isCustom && customEditing;
  const showShortcutHint = !isNativeMobile();

  const signature = JSON.stringify([
    settings.targetLang,
    lexicon.version,
    settings.ai.enabled,
    settings.ai.baseUrl,
    settings.ai.apiKey,
    settings.ai.model,
  ]);
  const signatureRef = useRef(signature);
  signatureRef.current = signature;
  const lastLookupSignatureRef = useRef(signature);

  const resetSelection = useCallback(() => {
    requestIdRef.current += 1;
    selectionRef.current = null;
    lastSelectionKeyRef.current = '';
    setSelection(null);
    setResult(null);
    setStatus('idle');
    setError(undefined);
    const active = window.getSelection();
    if (active && articleRef.current?.contains(active.anchorNode)) active.removeAllRanges();
  }, []);

  const performLookup = useCallback(
    async (nextSelection: SelectionState, options?: { force?: boolean; contextOverride?: string }) => {
      const currentSettings = settingsRef.current;
      const request: LookupRequest = {
        text: nextSelection.text,
        context: options?.contextOverride ?? nextSelection.context,
        targetLang: currentSettings.targetLang,
        sourceLang: 'auto',
        settings: { ai: currentSettings.ai },
      };
      const requestId = ++requestIdRef.current;
      const cacheKey = lookupCacheKey(request, lexiconRef.current.version);
      lastLookupSignatureRef.current = signatureRef.current;
      selectionRef.current = nextSelection;
      setSelection(nextSelection);
      setError(undefined);

      if (!options?.force) {
        const cached = lookupCacheRef.current.get(cacheKey);
        if (cached) {
          setResult(cached);
          setStatus('success');
          return;
        }
      }

      setResult(null);
      setStatus('loading');
      try {
        const response = await lookup(
          { http: platformHttp, lexicon: lexiconRef.current },
          request,
        );
        if (requestId !== requestIdRef.current) return;
        lookupCacheRef.current.set(cacheKey, response);
        setResult(response);
        setStatus('success');
        if (settingsRef.current.autoCopy && response.translation) {
          void copyText(response.translation);
        }
      } catch (cause) {
        if (requestId !== requestIdRef.current) return;
        setStatus('error');
        setError(cause instanceof Error ? cause.message : '查询失败，请检查网络连接后重试。');
      }
    },
    [],
  );

  // Re-run the active lookup when the target language, lexicon, or AI settings change.
  useEffect(() => {
    if (!selectionRef.current) return;
    if (lastLookupSignatureRef.current === signature) return;
    void performLookup(selectionRef.current, { force: true });
  }, [signature, performLookup]);

  // Listen to native selection changes (mouse drag, keyboard, and touch long-press handles).
  useEffect(() => {
    if (editingCustom) return;
    let timer: number | undefined;
    let lastTouchAt = 0;

    const delay = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      if (Date.now() - lastTouchAt < 1800) return 760;
      return coarse ? 680 : 300;
    };

    const emitSelection = () => {
      const container = articleRef.current;
      if (!container) return;
      const { selection: next, tooLong } = extractSelection(container);
      if (tooLong) {
        const key = `too-long:${Date.now()}`;
        lastSelectionKeyRef.current = key;
        onToast(`一次最多查询 ${MAX_SELECTION_CHARS} 个字符，请缩短选区。`);
        return;
      }
      if (!next) return;
      const key = `${next.blockIndex}|${next.text}|${next.context.slice(0, 80)}`;
      if (key === lastSelectionKeyRef.current) return;
      lastSelectionKeyRef.current = key;
      void performLookup(next);
    };

    const schedule = (force = false) => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(emitSelection, force ? 0 : delay());
    };

    const onSelectionChange = () => {
      const active = window.getSelection();
      if (!active || active.isCollapsed || active.rangeCount === 0) {
        if (timer) window.clearTimeout(timer);
        return;
      }
      if (articleRef.current?.contains(active.anchorNode)) schedule();
    };
    const onPointerUp = () => schedule();
    const onTouchDetected = () => {
      lastTouchAt = Date.now();
    };

    document.addEventListener('selectionchange', onSelectionChange);
    const container = articleRef.current;
    container?.addEventListener('pointerup', onPointerUp);
    container?.addEventListener('touchend', onPointerUp);
    container?.addEventListener('touchstart', onTouchDetected, { passive: true });
    return () => {
      if (timer) window.clearTimeout(timer);
      document.removeEventListener('selectionchange', onSelectionChange);
      container?.removeEventListener('pointerup', onPointerUp);
      container?.removeEventListener('touchend', onPointerUp);
      container?.removeEventListener('touchstart', onTouchDetected);
    };
  }, [editingCustom, blocks, performLookup, onToast]);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
    };
  }, []);

  const selectArticle = (next: Article) => {
    if (mode === 'library' && next.id === activeArticleId) return;
    resetSelection();
    setMode('library');
    setCustomEditing(false);
    setActiveArticleId(next.id);
  };

  const selectCustom = () => {
    resetSelection();
    setMode('custom');
    setCustomEditing(true);
  };

  const handlePasteFromClipboard = async () => {
    const text = await readClipboardText();
    if (!text.trim()) {
      onToast('剪贴板里没有可读取的文字，或系统尚未授权读取');
      return;
    }
    setCustomDraft((previous) => (previous.trim() ? `${previous.trimEnd()}\n\n${text.trim()}` : text.trim()));
    onToast('已从剪贴板粘贴文本');
  };

  const loadCustomText = () => {
    const parsed = parseCustomBlocks(customDraft);
    if (parsed.length === 0) {
      onToast('先粘贴或输入一些文字，再生成阅读页');
      return;
    }
    resetSelection();
    setCustomBlocks(parsed);
    setCustomEditing(false);
    onToast(`已生成阅读页（${parsed.length} 个段落），划选文字即可查询`);
  };

  const cancelCustomEditing = () => {
    if (customBlocks.length > 0) {
      setCustomEditing(false);
    } else {
      setMode('library');
      setCustomEditing(false);
    }
  };

  const retry = () => {
    const current = selectionRef.current ?? selection;
    if (current) void performLookup(current, { force: true });
  };

  const inspectTerm = (term: string, context?: string) => {
    const previous = selectionRef.current;
    void performLookup(
      {
        text: term,
        context: context || previous?.context || term,
        blockIndex: previous?.blockIndex ?? -1,
      },
      { contextOverride: context || previous?.context || term },
    );
  };

  const activeBlockIndex = selection?.blockIndex ?? -1;
  const inlinePanelVisible = activeBlockIndex >= 0 && activeBlockIndex < blocks.length;

  const inlinePanel = (
    <div className="inline-result-slot">
      <div className="inline-result-bar">
        <span>
          <Sparkles size={13} />
          字里 · 即时查词
        </span>
        <button type="button" onClick={resetSelection} aria-label="关闭查询结果">
          <X size={15} />
        </button>
      </div>
      <ResultPanel
        status={status}
        result={result}
        error={error}
        query={selection?.text}
        variant="dock"
        onRetry={retry}
        onInspectTerm={inspectTerm}
        onToast={onToast}
      />
    </div>
  );

  return (
    <div className="reader-page">
      <ReaderHero />

      <section className="reader-library" aria-label="阅读材料与语言">
        <ArticleTabs
          mode={mode}
          activeId={activeArticleId}
          onSelectArticle={selectArticle}
          onSelectCustom={selectCustom}
        />
        <div className="quick-settings">
          <label className="target-label" htmlFor="reader-target-language">
            <Globe2 size={14} />
            翻译为
          </label>
          <div className="select-wrap">
            <select
              id="reader-target-language"
              value={settings.targetLang}
              onChange={(event) => onTargetLangChange(event.target.value)}
            >
              {LANGUAGES.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.zhName}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <div className="mobile-hint">
        <ScanText size={15} />
        <span>长按正文中的词句并拖动选取，结果会展开在段落下方，不遮挡原文。</span>
      </div>

      <div className="reader-desk">
        {editingCustom ? (
          <section className="custom-editor" aria-label="粘贴自己的文本">
            <div className="custom-editor-head">
              <div>
                <span className="sheet-kicker">YOUR OWN TEXT</span>
                <h2>把想读的文字带进来。</h2>
                <p>粘贴文章、论文段落或任意句子。内容只保存在当前设备，不会上传到字里的服务器。</p>
              </div>
              <button
                type="button"
                className="icon-btn editor-close"
                onClick={cancelCustomEditing}
                aria-label="关闭编辑器"
              >
                <X size={18} />
              </button>
            </div>
            <input
              className="custom-title-input"
              type="text"
              value={customTitle}
              maxLength={80}
              placeholder="标题（可选）"
              onChange={(event) => setCustomTitle(event.target.value)}
              aria-label="文本标题"
            />
            <textarea
              className="custom-textarea"
              value={customDraft}
              placeholder="在这里粘贴或输入文字…&#10;&#10;小提示：单独一行的「# 小标题」会变成章节标题，「> 一句话」会变成引文。"
              onChange={(event) => setCustomDraft(event.target.value)}
              spellCheck={false}
              aria-label="要阅读的文本"
            />
            <div className="custom-editor-foot">
              <div className="editor-foot-left">
                <button type="button" className="btn btn-ghost" onClick={() => void handlePasteFromClipboard()}>
                  <ClipboardPaste size={15} />
                  从剪贴板粘贴
                </button>
                <span className="char-count">{customDraft.trim().length.toLocaleString('zh-CN')} 字符</span>
              </div>
              <div className="editor-foot-right">
                <button type="button" className="btn btn-ghost" onClick={cancelCustomEditing}>
                  取消
                </button>
                <button type="button" className="btn btn-primary" onClick={loadCustomText} disabled={!customDraft.trim()}>
                  生成阅读页
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          </section>
        ) : (
          <article className={`reading-sheet accent-${accent}`} aria-label="阅读正文">
            <header className="sheet-header">
              <div className="sheet-topline">
                <span className="sheet-tag">
                  <span className="sheet-tag-dot" />
                  {docTag}
                </span>
                {isCustom && (
                  <button
                    type="button"
                    className="sheet-edit-btn"
                    onClick={() => {
                      resetSelection();
                      setCustomEditing(true);
                    }}
                  >
                    <FilePenLine size={13} />
                    编辑文本
                  </button>
                )}
              </div>
              <h2 className="sheet-title">{docTitle}</h2>
              <p className="sheet-deck">{docDeck}</p>
              <div className="sheet-byline">
                <span className="byline-mark">字</span>
                <span>{docSource}</span>
                <span className="byline-dot">·</span>
                <span>约 {docMinutes} 分钟</span>
                {docLang && (
                  <>
                    <span className="byline-dot">·</span>
                    <span>{languageZhName(docLang)}</span>
                  </>
                )}
              </div>
            </header>

            <div className="article-body" ref={articleRef}>
              {blocks.length === 0 && (
                <div className="empty-article">
                  <p>还没有可阅读的文字。</p>
                </div>
              )}
              {blocks.map((block, index) => {
                const kind = block.kind ?? 'p';
                const shared = {
                  'data-block-index': index,
                  'data-block-text': block.text,
                  className: `article-block block-${kind}`,
                };
                return (
                  <Fragment key={`${mode}-${activeArticleId}-${customBlocks.length}-${index}`}>
                    {kind === 'h2' ? (
                      <h3 {...shared}>{block.text}</h3>
                    ) : kind === 'quote' ? (
                      <blockquote {...shared}>
                        <span className="quote-mark">“</span>
                        {block.text}
                      </blockquote>
                    ) : (
                      <p {...shared}>{block.text}</p>
                    )}
                    {inlinePanelVisible && activeBlockIndex === index && inlinePanel}
                  </Fragment>
                );
              })}
            </div>

            <footer className="sheet-footer">
              <span className="sheet-end-mark">
                <i />
                <Check size={12} />
                <i />
              </span>
              <p>读到这里。选中任意不懂的词句试试看。</p>
            </footer>
          </article>
        )}

        <aside className="result-dock" aria-label="查询结果">
          <div className="dock-heading">
            <span className="dock-kicker">LOOKUP DESK</span>
            <span className="dock-status">
              <span className="live-dot" />
              字里词典
            </span>
          </div>
          <div className="dock-card">
            <ResultPanel
              status={status}
              result={result}
              error={error}
              query={selection?.text}
              variant="dock"
              showShortcutHint={showShortcutHint}
              onRetry={retry}
              onInspectTerm={inspectTerm}
              onToast={onToast}
            />
          </div>
          <p className="dock-footnote">
            词典释义来自公开在线词典，翻译由 MyMemory 提供。网络内容仅供参考，专业领域请以权威资料为准。
          </p>
        </aside>
      </div>

      <div className="mobile-dock" aria-label="查询结果">
        {selection && !inlinePanelVisible && (
          <div className="mobile-dock-card">
            <div className="inline-result-bar">
              <span>
                <Sparkles size={13} />
                字里 · 即时查词
              </span>
              <button type="button" onClick={resetSelection} aria-label="关闭查询结果">
                <X size={15} />
              </button>
            </div>
            <ResultPanel
              status={status}
              result={result}
              error={error}
              query={selection?.text}
              variant="dock"
              onRetry={retry}
              onInspectTerm={inspectTerm}
              onToast={onToast}
            />
          </div>
        )}
      </div>
    </div>
  );
}
