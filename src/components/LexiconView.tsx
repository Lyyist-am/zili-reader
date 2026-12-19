import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  CloudDownload,
  Database,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { DOMAINS, domainLabel, domainShort } from '../core/context';
import type { Domain, LexiconEntry, LexiconPack, LexiconSense } from '../core/types';
import type { Settings } from '../core/types';

export interface LexiconUpdateMessage {
  tone: 'ok' | 'info' | 'warn' | 'error';
  text: string;
}

interface LexiconViewProps {
  lexicon: { pack: LexiconPack; remote: boolean };
  settings: Settings;
  updating: boolean;
  updateMessage: LexiconUpdateMessage | null;
  lastCheckedAt: number | null;
  onCheckUpdate: () => void;
  onOpenSettings: () => void;
  onToast: (message: string) => void;
}

const PAGE_SIZE = 12;

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatDateTime(timestamp: number | null): string {
  if (!timestamp) return '尚未检查';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '尚未检查';
  return date.toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function entryMatchesQuery(entry: LexiconEntry, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    entry.term,
    entry.brief,
    entry.phonetic ?? '',
    ...(entry.aliases ?? []),
    ...(entry.tags ?? []),
    ...entry.senses.flatMap((sense) => [sense.label, sense.meaning, sense.note ?? '', ...(sense.keywords ?? [])]),
  ]
    .join(' ')
    .toLowerCase();
  return needle
    .split(/\s+/)
    .filter(Boolean)
    .every((part) => haystack.includes(part));
}

function SenseList({ senses }: { senses: LexiconSense[] }) {
  return (
    <div className="lex-sense-list">
      {senses.map((sense, index) => (
        <div className="lex-sense" key={`${sense.domain}-${sense.label}-${index}`}>
          <div className="lex-sense-head">
            <span className="mini-domain">{domainShort(sense.domain)}</span>
            <b>{sense.label}</b>
          </div>
          <p>{sense.meaning}</p>
          {sense.note && <small>{sense.note}</small>}
        </div>
      ))}
    </div>
  );
}

function LexiconCard({ entry }: { entry: LexiconEntry }) {
  return (
    <article className="lex-card">
      <div className="lex-card-top">
        <div className="lex-title-wrap">
          <h3>{entry.term}</h3>
          {entry.phonetic && <span className="lex-phonetic">/{entry.phonetic.replace(/^\/|\/$/g, '')}/</span>}
        </div>
        {entry.trending && (
          <span className="trend-pill">
            <TrendingUp size={12} />
            潮流热词
          </span>
        )}
      </div>

      {entry.aliases && entry.aliases.length > 0 && (
        <p className="lex-aliases">又称：{entry.aliases.join(' / ')}</p>
      )}
      <p className="lex-brief">{entry.brief}</p>

      {(entry.tags?.length ?? 0) > 0 && (
        <div className="lex-tags">
          {entry.tags?.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </div>
      )}

      <details className="lex-senses-details">
        <summary>
          <span>
            <BookOpen size={14} />
            {entry.senses.length} 种语境义
          </span>
          <ChevronDown size={15} className="details-chevron" />
        </summary>
        <div className="lex-sense-domains">
          {[...new Set(entry.senses.map((sense) => sense.domain))].map((domain) => (
            <span className="mini-domain" key={domain}>
              {domainLabel(domain)}
            </span>
          ))}
        </div>
        <SenseList senses={entry.senses} />
      </details>
    </article>
  );
}

export function LexiconView({
  lexicon,
  settings,
  updating,
  updateMessage,
  lastCheckedAt,
  onCheckUpdate,
  onOpenSettings,
}: LexiconViewProps) {
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState<Domain | 'all'>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const { pack, remote } = lexicon;

  const domainCount = useMemo(
    () => new Set(pack.entries.flatMap((entry) => entry.senses.map((sense) => sense.domain))).size,
    [pack],
  );
  const trendingCount = useMemo(() => pack.entries.filter((entry) => entry.trending).length, [pack]);

  const filtered = useMemo(() => {
    return pack.entries.filter((entry) => {
      if (domain !== 'all' && !entry.senses.some((sense) => sense.domain === domain)) return false;
      return entryMatchesQuery(entry, query);
    });
  }, [pack, domain, query]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, domain, pack.version]);

  const shown = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;
  const feedHost = (() => {
    try {
      return new URL(settings.lexiconFeedUrl).host;
    } catch {
      return settings.lexiconFeedUrl;
    }
  })();

  return (
    <div className="lexicon-page">
      <header className="page-intro lexicon-intro">
        <div>
          <span className="page-eyebrow">
            <span className="eyebrow-line" />
            LEXICON · 会生长的语境词库
          </span>
          <h1>
            词汇在变，
            <span>词库也要跟上。</span>
          </h1>
          <p>
            网络热词、AI 新语与专业术语，按领域归档，按语境取义。字里会定期从订阅源拉取新版本，
            校验后自动替换；即使更新失败，你手上的词库也依然可用。
          </p>
        </div>
        <div className="intro-seal" aria-hidden="true">
          <span>语境</span>
          <b>字里</b>
          <small>LEXICON</small>
        </div>
      </header>

      <section className="lexicon-overview" aria-label="词库状态">
        <div className="lex-stat-card primary">
          <span className="lex-stat-label">当前词库版本</span>
          <strong>{pack.version}</strong>
          <small>{remote ? '已加载远程更新包' : '内置基础词库'}</small>
        </div>
        <div className="lex-stat-card">
          <span className="lex-stat-label">收录词条</span>
          <strong>{pack.entries.length.toLocaleString('zh-CN')}</strong>
          <small>条，自动与内置词库合并去重</small>
        </div>
        <div className="lex-stat-card">
          <span className="lex-stat-label">覆盖领域</span>
          <strong>{domainCount}</strong>
          <small>个专业与生活语境</small>
        </div>
        <div className="lex-stat-card">
          <span className="lex-stat-label">潮流热词</span>
          <strong>{trendingCount}</strong>
          <small>个，持续追踪网络语境</small>
        </div>
      </section>

      <section className="update-panel">
        <div className="update-main">
          <div className="update-icon">
            <CloudDownload size={24} />
          </div>
          <div className="update-copy">
            <div className="update-title-row">
              <h2>自动更新</h2>
              <span className={`status-pill ${settings.autoUpdateLexicon ? 'on' : 'off'}`}>
                <span className="live-dot" />
                {settings.autoUpdateLexicon ? '已开启' : '已暂停'}
              </span>
            </div>
            <p>
              {settings.autoUpdateLexicon
                ? '每 6 小时检查一次订阅源，启动时也会自动检查。新版本校验通过后原子替换，失败则保留旧包。'
                : '自动检查已关闭，你仍然可以随时手动检查更新。可在设置中重新开启。'}
            </p>
            <div className="update-facts">
              <span>
                <Database size={13} />
                订阅源：{feedHost || '未配置'}
              </span>
              <span>
                <RefreshCw size={13} />
                上次检查：{formatDateTime(lastCheckedAt)}
              </span>
              <span>
                <Sparkles size={13} />
                词库更新：{formatDate(pack.updatedAt)}
              </span>
            </div>
          </div>
        </div>
        <div className="update-actions">
          <button type="button" className="btn btn-primary btn-update" onClick={onCheckUpdate} disabled={updating}>
            <RefreshCw size={15} className={updating ? 'spin' : ''} />
            {updating ? '正在检查…' : '立即检查更新'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onOpenSettings}>
            <Settings2 size={15} />
            订阅设置
          </button>
        </div>
        {updateMessage && (
          <div className={`update-message tone-${updateMessage.tone}`} role="status">
            {updateMessage.tone === 'error' || updateMessage.tone === 'warn' ? (
              <CircleAlert size={16} />
            ) : (
              <CheckCircle2 size={16} />
            )}
            <span>{updateMessage.text}</span>
          </div>
        )}
      </section>

      <section className="update-flow" aria-label="更新机制">
        <div className="flow-step">
          <span className="flow-num">01</span>
          <div>
            <h3>定时拉取</h3>
            <p>从 HTTPS 订阅地址读取公开词库清单，无需重新安装软件。</p>
          </div>
        </div>
        <ArrowRight size={17} className="flow-arrow" />
        <div className="flow-step">
          <span className="flow-num">02</span>
          <div>
            <h3>校验与版本比较</h3>
            <p>检查结构、字段和版本号，拒绝损坏或被篡改的内容。</p>
          </div>
        </div>
        <ArrowRight size={17} className="flow-arrow" />
        <div className="flow-step">
          <span className="flow-num">03</span>
          <div>
            <h3>平滑合并生效</h3>
            <p>加载新词义并保留内置基础包，下次划词立刻使用新语料。</p>
          </div>
        </div>
      </section>

      <section className="lexicon-browser" aria-label="浏览词库">
        <div className="browser-heading">
          <div>
            <span className="section-kicker">EXPLORE THE WORDS</span>
            <h2>浏览词库</h2>
          </div>
          <div className="browser-tools">
            <div className="search-field lexicon-search">
              <Search size={16} />
              <input
                type="search"
                value={query}
                placeholder="搜索词条、释义或标签…"
                aria-label="搜索词库"
                onChange={(event) => setQuery(event.target.value)}
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="domain-filters" role="group" aria-label="按领域筛选">
          <button
            type="button"
            className={`filter-chip ${domain === 'all' ? 'active' : ''}`}
            onClick={() => setDomain('all')}
          >
            全部领域
            <span>{pack.entries.length}</span>
          </button>
          {DOMAINS.map((item) => {
            const count = pack.entries.filter((entry) =>
              entry.senses.some((sense) => sense.domain === item.key),
            ).length;
            return (
              <button
                type="button"
                key={item.key}
                className={`filter-chip ${domain === item.key ? 'active' : ''}`}
                onClick={() => setDomain(item.key)}
              >
                {item.label}
                <span>{count}</span>
              </button>
            );
          })}
        </div>

        <div className="result-summary-line">
          <span>
            找到 <b>{filtered.length}</b> 个词条
            {domain !== 'all' && ` · ${domainLabel(domain)}`}
            {query.trim() && ` · “${query.trim()}”`}
          </span>
          {filtered.length > 0 && (
            <span className="summary-count">
              显示 {shown.length} / {filtered.length}
            </span>
          )}
        </div>

        {shown.length === 0 ? (
          <div className="lexicon-empty">
            <div className="lexicon-empty-icon">
              <Search size={24} />
            </div>
            <h3>词库里暂时没有这个词。</h3>
            <p>换个关键词，或清除领域筛选再试试。你也可以在阅读页直接联网查询它。</p>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setQuery('');
                setDomain('all');
              }}
            >
              清除筛选
            </button>
          </div>
        ) : (
          <div className="lexicon-grid">
            {shown.map((entry) => (
              <LexiconCard key={entry.term} entry={entry} />
            ))}
          </div>
        )}

        {hasMore && (
          <div className="load-more-row">
            <button type="button" className="btn btn-soft" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
              显示更多词条
              <ChevronDown size={15} />
            </button>
          </div>
        )}
      </section>

      <section className="lexicon-note">
        <BadgeCheck size={18} />
        <div>
          <h3>词库从哪里来？</h3>
          <p>
            内置词库与订阅词库均为开源语料文件；订阅源与软件代码分开更新，因此新热词不必等待应用商店审核。
            词库释义经过编辑，但与具体文章语境不完全匹配时，仍会同时展示在线词典和 AI 语境摘要作为参考。
          </p>
        </div>
        <ShieldCheck size={18} />
      </section>
    </div>
  );
}
