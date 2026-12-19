import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Languages,
  LoaderCircle,
  RefreshCw,
  ScanText,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { domainLabel, domainShort } from '../core/context';
import { getLanguage, languageZhName } from '../core/languages';
import { copyText, openExternal, speakText } from '../platform/bridge';
import type { LookupResult } from '../core/types';

export type LookupStatus = 'idle' | 'loading' | 'success' | 'error';

export interface ResultPanelProps {
  status: LookupStatus;
  result: LookupResult | null;
  error?: string;
  query?: string;
  variant?: 'dock' | 'overlay';
  showShortcutHint?: boolean;
  onRetry?: () => void;
  onInspectTerm?: (term: string, context?: string) => void;
  onToast?: (message: string) => void;
}

function textBand(text: string | undefined, shortLimit: number, mediumLimit: number): 'short' | 'medium' | 'long' | 'xlong' {
  const length = (text ?? '').trim().length;
  if (length <= shortLimit) return 'short';
  if (length <= mediumLimit) return 'medium';
  if (length <= mediumLimit * 3.2) return 'long';
  return 'xlong';
}

function looksLikeTerm(query: string): boolean {
  return query.length <= 26 && !/[。！？!?；;]/.test(query) && !/\n/.test(query);
}

function renderWithHighlight(context: string, query: string) {
  if (!query || query.length > 80) return context;
  const at = context.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0) return context;
  return (
    <>
      {context.slice(0, at)}
      <mark>{context.slice(at, at + query.length)}</mark>
      {context.slice(at + query.length)}
    </>
  );
}

function buildCopyText(result: LookupResult): string {
  const lines: string[] = [result.query];
  if (result.phonetic) lines.push(`/${result.phonetic.replace(/^\/|\/$/g, '')}/`);
  if (result.summary) {
    lines.push('', `【概要】${result.summary}`);
  }
  if (result.contextHit) {
    const sense = result.contextHit.sense;
    lines.push('', `【语境义 · ${domainLabel(sense.domain)} / ${sense.label}】${sense.meaning}`);
  }
  if (result.translation) {
    lines.push('', `【译文 · ${languageZhName(result.targetLang)}】${result.translation}`);
  }
  if (result.definitions.length > 0) {
    lines.push('', '【词典释义】');
    for (const item of result.definitions) {
      lines.push(`${item.partOfSpeech ? `${item.partOfSpeech} ` : ''}${item.meaning}`);
    }
  }
  if (result.mode === 'passage' && result.lexiconMatches.length > 0) {
    lines.push('', '【文中术语】');
    for (const hit of result.lexiconMatches) {
      lines.push(`${hit.term}（${hit.sense.label}）：${hit.sense.meaning}`);
    }
  }
  return lines.join('\n').trim();
}

function Skeleton({ query }: { query?: string }) {
  return (
    <div className="result-loading" aria-live="polite" aria-busy="true">
      <div className="loading-kicker">
        <LoaderCircle size={16} className="spin" />
        <span>正在读懂这段语境</span>
      </div>
      {query && <div className="loading-query">{query}</div>}
      <div className="skeleton-block">
        <div className="skeleton skeleton-label" />
        <div className="skeleton skeleton-line w-92" />
        <div className="skeleton skeleton-line w-78" />
        <div className="skeleton skeleton-line w-55" />
      </div>
      <div className="skeleton-block second">
        <div className="skeleton skeleton-label short" />
        <div className="skeleton skeleton-line w-86" />
        <div className="skeleton skeleton-line w-64" />
      </div>
      <div className="loading-steps">
        <span>语境词库</span>
        <i />
        <span>在线释义</span>
        <i />
        <span>多语翻译</span>
      </div>
    </div>
  );
}

function IdleState({ showShortcutHint }: { showShortcutHint?: boolean }) {
  return (
    <div className="result-empty">
      <div className="empty-art" aria-hidden="true">
        <span className="empty-ring ring-one" />
        <span className="empty-ring ring-two" />
        <span className="empty-glyph">译</span>
        <span className="empty-tick tick-one">A</span>
        <span className="empty-tick tick-two">あ</span>
      </div>
      <p className="empty-eyebrow">YOUR READING COMPANION</p>
      <h3>把不懂的词，留在这里。</h3>
      <p className="empty-desc">
        在正文中拖选词句；手机端长按文字并拖动选取。结果会显示在旁边，不遮挡原文。
      </p>
      <ol className="empty-steps">
        <li>
          <span>01</span>
          <div>
            <b>选中文字</b>
            <small>词、术语或整句话都可以</small>
          </div>
        </li>
        <li>
          <span>02</span>
          <div>
            <b>读懂语境</b>
            <small>按所在段落选出合适的专业义项</small>
          </div>
        </li>
        <li>
          <span>03</span>
          <div>
            <b>即时翻译</b>
            <small>目标语言可随时切换</small>
          </div>
        </li>
      </ol>
      {showShortcutHint && (
        <div className="empty-shortcut">
          <kbd>Ctrl</kbd>
          <span>+</span>
          <kbd>Shift</kbd>
          <span>+</span>
          <kbd>D</kbd>
          <small>在任意软件里划词，也能唤出浮窗</small>
        </div>
      )}
    </div>
  );
}

export function ResultPanel({
  status,
  result,
  error,
  query,
  variant = 'dock',
  showShortcutHint,
  onRetry,
  onInspectTerm,
  onToast,
}: ResultPanelProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  const copy = async (text: string, key: string, label: string) => {
    const ok = await copyText(text);
    if (!ok) {
      onToast?.('复制失败，请手动选择文字复制');
      return;
    }
    setCopiedKey(key);
    onToast?.(`${label}已复制`);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const speak = async (text: string, locale: string) => {
    const ok = await speakText(text, locale);
    if (!ok) onToast?.('当前系统没有可用的语音朗读引擎');
  };

  if (status === 'idle') {
    return (
      <div className={`result-panel variant-${variant}`}>
        <IdleState showShortcutHint={showShortcutHint} />
      </div>
    );
  }

  if (status === 'loading') {
    return (
      <div className={`result-panel variant-${variant}`}>
        <Skeleton query={query} />
      </div>
    );
  }

  if (status === 'error' || !result) {
    return (
      <div className={`result-panel variant-${variant}`}>
        <div className="result-error" role="alert">
          <div className="error-icon">
            <AlertTriangle size={24} />
          </div>
          <h3>这次没查成</h3>
          <p>{error || '查询服务暂时没有回应，请稍后再试。'}</p>
          {onRetry && (
            <button type="button" className="btn btn-primary" onClick={onRetry}>
              <RefreshCw size={15} />
              再试一次
            </button>
          )}
        </div>
      </div>
    );
  }

  const sourceLocale = getLanguage(result.sourceLang)?.speech ?? 'en-US';
  const targetLocale = getLanguage(result.targetLang)?.speech ?? 'zh-CN';
  const queryLengthClass = `query-${textBand(result.query, 14, 34)}`;
  const sameLanguage = result.sourceLang === result.targetLang;
  const summaryLengthClass = `text-${textBand(result.summary, 38, 96)}`;
  const translationLengthClass = `text-${textBand(result.translation, 48, 120)}`;
  const hit = result.contextHit;
  const copyableText = buildCopyText(result);
  const otherSenses = hit?.otherSenses ?? [];

  return (
    <div className={`result-panel variant-${variant} query-${textBand(result.query, 14, 34)}`} aria-live="polite">
      <header className="result-head">
        <div className="result-head-top">
          <div className="result-eyebrow">
            <span className="live-dot" />
            <span>{result.mode === 'term' ? 'CONTEXT LOOKUP' : 'PASSAGE LOOKUP'}</span>
            <span className="dot-sep">·</span>
            <span>{result.cached ? '来自本地缓存' : '刚刚查询'}</span>
          </div>
          <div className="result-head-actions">
            <button
              type="button"
              className="icon-btn"
              title="朗读原文"
              aria-label="朗读原文"
              onClick={() => void speak(result.query, sourceLocale)}
            >
              <Volume2 size={17} />
            </button>
            <button
              type="button"
              className={`icon-btn ${copiedKey === 'all' ? 'is-done' : ''}`}
              title="复制全部结果"
              aria-label="复制全部结果"
              onClick={() => void copy(copyableText, 'all', '查询结果')}
            >
              {copiedKey === 'all' ? <Check size={17} /> : <Copy size={17} />}
            </button>
          </div>
        </div>
        <h2 className={`result-query ${queryLengthClass}`}>{result.query}</h2>
        <div className="result-meta">
          {result.phonetic && (
            <span className="result-phonetic">/{result.phonetic.replace(/^\/|\/$/g, '')}/</span>
          )}
          <span className="lang-route">
            <span>{languageZhName(result.sourceLang)}</span>
            <ArrowRight size={12} />
            <span>{languageZhName(result.targetLang)}</span>
          </span>
          {result.aiEnhanced && (
            <span className="meta-badge ai">
              <Sparkles size={11} />
              AI 增强
            </span>
          )}
        </div>
      </header>

      {result.summary && (
        <section className="res-section summary-section">
          <div className="section-heading">
            <span className="section-label">
              <Sparkles size={15} />
              {result.summaryIsFallback ? '简要释义' : '语境速览'}
            </span>
            {onInspectTerm && result.mode === 'term' && (
              <button
                type="button"
                className="text-btn"
                onClick={() => onInspectTerm(result.query, result.contextUsed)}
                title="重新查询"
              >
                <RefreshCw size={12} />
                重新查询
              </button>
            )}
          </div>
          <p className={`summary-text ${summaryLengthClass}`}>{result.summary}</p>
          {result.summary?.startsWith('译文：') === false && result.mode === 'term' && hit && (
            <div className="summary-hint">
              <span className="hint-dot" />
              {result.aiEnhanced ? '由 AI 结合整段语境生成' : '结合本地语境词库与在线释义概括'}
            </div>
          )}
        </section>
      )}

      {hit && (
        <section className="res-section sense-section">
          <div className="sense-topline">
            <span className="sense-domain">{domainShort(hit.domain)}</span>
            <span className="sense-label">{hit.sense.label}</span>
            <span className="sense-caption">当前语境义</span>
          </div>
          <p className={`sense-meaning text-${textBand(hit.sense.meaning, 55, 130)}`}>{hit.sense.meaning}</p>
          {hit.sense.note && <p className="sense-note">{hit.sense.note}</p>}
          {hit.sense.example && (
            <blockquote className="sense-example">
              <span>例</span>
              {hit.sense.example}
            </blockquote>
          )}
          {otherSenses.length > 0 && (
            <details className="other-senses">
              <summary>
                <span>查看该词的另外 {otherSenses.length} 种语境义</span>
                <ChevronDown size={15} />
              </summary>
              <ul>
                {otherSenses.map((sense, index) => (
                  <li key={`${sense.domain}-${sense.label}-${index}`}>
                    <div>
                      <span className="mini-domain">{domainShort(sense.domain)}</span>
                      <b>{sense.label}</b>
                    </div>
                    <p>{sense.meaning}</p>
                    {sense.note && <small>{sense.note}</small>}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {(result.translation || !sameLanguage) && (
        <section className="res-section translation-section">
          <div className="section-heading">
            <span className="section-label">
              <Languages size={15} />
              译为{languageZhName(result.targetLang)}
            </span>
            {result.translation && (
              <div className="section-actions">
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => void speak(result.translation ?? '', targetLocale)}
                >
                  <Volume2 size={13} />
                  朗读
                </button>
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => void copy(result.translation ?? '', 'translation', '译文')}
                >
                  {copiedKey === 'translation' ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === 'translation' ? '已复制' : '复制'}
                </button>
              </div>
            )}
          </div>
          {result.translation ? (
            <p className={`translation-text ${translationLengthClass}`}>{result.translation}</p>
          ) : (
            <p className="muted-line">翻译服务暂时没有回应，稍后点「重新查询」再试一次。</p>
          )}
        </section>
      )}

      {result.mode === 'passage' && result.lexiconMatches.length > 0 && (
        <section className="res-section passage-terms">
          <div className="section-heading">
            <span className="section-label">
              <BookOpen size={15} />
              文中术语
            </span>
            <span className="section-counter">{result.lexiconMatches.length} 个</span>
          </div>
          <div className="term-list">
            {result.lexiconMatches.map((match, index) => {
              const card = (
                <>
                  <div className="term-tag-row">
                    <span className="mini-domain">{domainShort(match.sense.domain)}</span>
                    <strong>{match.term}</strong>
                    <span className="term-arrow">
                      <ArrowRight size={13} />
                    </span>
                  </div>
                  <p>{match.sense.meaning}</p>
                </>
              );
              return onInspectTerm ? (
                <button
                  type="button"
                  className="term-card"
                  key={`${match.term}-${match.matchedText}-${index}`}
                  onClick={() => onInspectTerm(match.term, result.query)}
                >
                  {card}
                </button>
              ) : (
                <div className="term-card" key={`${match.term}-${match.matchedText}-${index}`}>
                  {card}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {result.definitions.length > 0 && (
        <section className="res-section definitions-section">
          <div className="section-heading">
            <span className="section-label">
              <BookOpen size={15} />
              词典释义
            </span>
            <span className="section-counter">{result.definitions.length} 条</span>
          </div>
          <ul className="definition-list">
            {result.definitions.map((definition, index) => (
              <li key={`${definition.source}-${index}-${definition.meaning.slice(0, 18)}`}>
                <div className="definition-meta">
                  {definition.partOfSpeech && <span className="pos-pill">{definition.partOfSpeech}</span>}
                  <span className="definition-source">{definition.source}</span>
                </div>
                <p>{definition.meaning}</p>
                {definition.example && <blockquote>“{definition.example}”</blockquote>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result.contextUsed && (
        <details className="context-quote">
          <summary>
            <ScanText size={14} />
            <span>查看取词语境</span>
            <ChevronDown size={14} className="details-chevron" />
          </summary>
          <p>“{renderWithHighlight(result.contextUsed, result.query)}”</p>
        </details>
      )}

      {result.warnings.length > 0 && (
        <div className="result-warnings">
          {result.warnings.map((warning) => (
            <p key={warning}>
              <AlertTriangle size={13} />
              <span>{warning}</span>
            </p>
          ))}
        </div>
      )}

      {result.sources.length > 0 && (
        <footer className="result-sources">
          <span className="sources-label">来源</span>
          <div className="source-list">
            {result.sources.map((source, index) =>
              source.url ? (
                <button
                  type="button"
                  key={`${source.name}-${index}`}
                  className="source-chip"
                  title={`打开 ${source.name}`}
                  onClick={() => openExternal(source.url!)}
                >
                  {source.name}
                  <ExternalLink size={11} />
                </button>
              ) : (
                <span className="source-chip static" key={`${source.name}-${index}`}>
                  {source.name}
                </span>
              ),
            )}
          </div>
        </footer>
      )}
    </div>
  );
}
