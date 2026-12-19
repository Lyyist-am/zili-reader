import { useCallback, useEffect, useState } from 'react';
import {
  Accessibility,
  Bot,
  Check,
  ChevronDown,
  CircleAlert,
  CloudDownload,
  Eye,
  EyeOff,
  Globe2,
  Keyboard,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trash2,
} from 'lucide-react';
import { LANGUAGES } from '../core/languages';
import { formatShortcut } from '../core/settings';
import { overlayNativePlugin, runtimePlatform } from '../platform/bridge';
import type { Settings } from '../core/types';
import type { LexiconUpdateMessage } from './LexiconView';

interface SettingsViewProps {
  settings: Settings;
  updating: boolean;
  updateMessage: LexiconUpdateMessage | null;
  lastCheckedAt: number | null;
  onSave: (next: Settings) => Promise<{ ok: boolean; error?: string }>;
  onCheckUpdate: () => void;
  onClearCache: () => void;
  onToast: (message: string) => void;
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-knob" />
    </button>
  );
}

function normalizeShortcutKey(event: KeyboardEvent): string | null {
  const key = event.key;
  if (['Control', 'Shift', 'Alt', 'Meta', 'OS', 'CapsLock'].includes(key)) return null;
  if (/^[a-z0-9]$/i.test(key)) return key.toUpperCase();
  if (/^F([1-9]|1[0-2])$/i.test(key)) return key.toUpperCase();
  if (key === ' ') return 'Space';
  return null;
}

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function SettingsView({
  settings,
  updating,
  updateMessage,
  lastCheckedAt,
  onSave,
  onCheckUpdate,
  onClearCache,
  onToast,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<Settings>(settings);
  const [recording, setRecording] = useState(false);
  const [shortcutError, setShortcutError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [accessibilityEnabled, setAccessibilityEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    setDraft(settings);
    setShortcutError(null);
    setSaveError(null);
  }, [settings]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);
  const platform = runtimePlatform();
  const isDesktop = platform === 'desktop';
  const displayShortcut = formatShortcut(draft.shortcut, platform === 'android' || platform === 'ios' ? 'android' : platform === 'web' ? 'win32' : platform);

  useEffect(() => {
    if (platform !== 'android') return;
    let alive = true;
    const refresh = () => {
      overlayNativePlugin()
        ?.isAccessibilityEnabled()
        .then((result) => {
          if (alive) setAccessibilityEnabled(Boolean(result.enabled));
        })
        .catch(() => {
          if (alive) setAccessibilityEnabled(false);
        });
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      alive = false;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [platform]);

  const updateDraft = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setDraft((previous) => ({ ...previous, [key]: value }));
    setSaveError(null);
  }, []);

  const updateAi = useCallback(<K extends keyof Settings['ai']>(key: K, value: Settings['ai'][K]) => {
    setDraft((previous) => ({ ...previous, ai: { ...previous.ai, [key]: value } }));
    setSaveError(null);
  }, []);

  useEffect(() => {
    if (!recording) return;
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setRecording(false);
        setShortcutError(null);
        return;
      }
      const key = normalizeShortcutKey(event);
      if (!key) {
        if (!['Control', 'Shift', 'Alt', 'Meta', 'OS', 'CapsLock'].includes(event.key)) {
          setShortcutError('暂时只支持字母、数字、空格与 F1–F12 作为快捷键主体');
        }
        return;
      }
      const modifiers: string[] = [];
      if (event.ctrlKey || event.metaKey) modifiers.push('CommandOrControl');
      if (event.altKey) modifiers.push('Alt');
      if (event.shiftKey) modifiers.push('Shift');
      if (!modifiers.includes('CommandOrControl') && !modifiers.includes('Alt')) {
        setShortcutError('请至少搭配 Ctrl / ⌘ 或 Alt 中的一个修饰键');
        return;
      }
      setDraft((previous) => ({ ...previous, shortcut: [...modifiers, key].join('+') }));
      setShortcutError(null);
      setSaveError(null);
      setRecording(false);
      onToast('快捷键已更新，保存设置后生效');
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recording, onToast]);

  const validate = (): string | null => {
    if (!LANGUAGES.some((language) => language.code === draft.targetLang)) return '请选择受支持的目标翻译语言。';
    const feed = draft.lexiconFeedUrl.trim();
    if (draft.autoUpdateLexicon || feed) {
      try {
        const url = new URL(feed);
        const localHttp = url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);
        if (url.protocol !== 'https:' && !localHttp) return '词库订阅地址必须使用 HTTPS（本地调试可用 http://localhost 或 127.0.0.1）。';
      } catch {
        return '词库订阅地址不是有效的 URL，请检查后再保存。';
      }
    }
    if (draft.ai.enabled) {
      if (!draft.ai.baseUrl.trim() || !isValidUrl(draft.ai.baseUrl.trim())) return 'AI 增强已开启，请填写有效的 API 地址（以 http:// 或 https:// 开头）。';
      if (!draft.ai.model.trim()) return 'AI 增强已开启，请填写模型名称。';
      if (!draft.ai.apiKey.trim()) return 'AI 增强已开启，请填写 API Key；如果不想使用 AI 增强，可以关闭此开关。';
    }
    return null;
  };

  const save = async () => {
    const problem = validate();
    if (problem) {
      setSaveError(problem);
      return;
    }
    const next: Settings = {
      ...draft,
      targetLang: draft.targetLang,
      lexiconFeedUrl: draft.lexiconFeedUrl.trim(),
      autoHideSeconds: Math.min(120, Math.max(8, Math.round(draft.autoHideSeconds))),
      ai: {
        ...draft.ai,
        enabled: draft.ai.enabled,
        baseUrl: draft.ai.baseUrl.trim().replace(/\/+$/, ''),
        apiKey: draft.ai.apiKey.trim(),
        model: draft.ai.model.trim(),
      },
    };
    setSaving(true);
    setSaveError(null);
    const result = await onSave(next);
    setSaving(false);
    if (result.ok) {
      onToast('设置已保存');
    } else {
      setSaveError(result.error || '保存失败，请稍后再试');
    }
  };

  const restore = () => {
    setDraft(settings);
    setShortcutError(null);
    setSaveError(null);
    setRecording(false);
  };

  const lexicalCheckDisabled = updating || dirty;

  return (
    <div className="settings-page">
      <header className="page-intro settings-intro">
        <div>
          <span className="page-eyebrow">
            <span className="eyebrow-line" />
            SETTINGS · 按你的方式阅读
          </span>
          <h1>
            让字里，
            <span>更懂你的阅读习惯。</span>
          </h1>
          <p>设置仅保存在当前设备。更改会先留在草稿里，点击底部「保存设置」后才会生效。</p>
        </div>
        <div className="settings-intro-badge" aria-hidden="true">
          <SlidersHorizontal size={26} />
          <span>偏好设置</span>
        </div>
      </header>

      <div className="settings-stack">
        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-card-icon icon-blue">
              <Globe2 size={20} />
            </div>
            <div>
              <h2>语言与阅读</h2>
              <p>决定划词后译成哪种语言，以及结果如何呈现。</p>
            </div>
          </div>
          <div className="settings-rows">
            <div className="setting-row">
              <div className="setting-copy">
                <label htmlFor="settings-target-language">目标翻译语言</label>
                <p>自动识别原文语言，再翻译为你在这里选择的语言；若原文已是目标语言，则不重复翻译。</p>
              </div>
              <div className="select-wrap settings-select">
                <select
                  id="settings-target-language"
                  value={draft.targetLang}
                  onChange={(event) => updateDraft('targetLang', event.target.value)}
                >
                  {LANGUAGES.map((language) => (
                    <option key={language.code} value={language.code}>
                      {language.zhName} · {language.english}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} className="select-chevron" />
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-copy">
                <span className="setting-label">查询完成后自动复制译文</span>
                <p>默认关闭。开启后，每次翻译成功都会把译文写入系统剪贴板，方便立刻粘贴到别处。</p>
              </div>
              <Toggle
                checked={draft.autoCopy}
                onChange={(next) => updateDraft('autoCopy', next)}
                label="查询完成后自动复制译文"
              />
            </div>

            <div className="setting-row">
              <div className="setting-copy">
                <span className="setting-label">
                  <Timer size={15} />
                  划词浮窗自动收起
                </span>
                <p>浮窗在鼠标移入时暂停计时；也可以随时点击浮窗外的区域或按 Esc 收起。</p>
              </div>
              <div className="range-control">
                <input
                  type="range"
                  min={8}
                  max={120}
                  step={2}
                  value={draft.autoHideSeconds}
                  onChange={(event) => updateDraft('autoHideSeconds', Number(event.target.value))}
                  aria-label="划词浮窗自动收起秒数"
                />
                <span className="range-value">{draft.autoHideSeconds} 秒</span>
              </div>
            </div>
          </div>
        </section>

        {platform === 'android' && (
          <section className="settings-card settings-android-card">
            <div className="settings-card-head">
              <div className="settings-card-icon icon-neutral">
                <Accessibility size={20} />
              </div>
              <div>
                <h2>跨应用划词浮窗 <span className="optional-tag">Android</span></h2>
                <p>在浏览器、新闻或其他应用中长按选中文字，松开后回到字里，在独立浮层中查看释义与翻译。</p>
              </div>
              <div className="settings-head-toggle">
                <span className={`native-status ${accessibilityEnabled ? 'is-on' : ''}`}>
                  {accessibilityEnabled ? '已开启' : '未开启'}
                </span>
              </div>
            </div>
            <div className="settings-rows">
              <div className="setting-row">
                <div className="setting-copy">
                  <span className="setting-label">字里划词（系统无障碍服务）</span>
                  <p>
                    开启系统设置中的「字里划词」后，跨应用选中文字会自动唤起浮层。该服务只读取你主动选中的文字及所在段落；关闭后不会运行。
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    overlayNativePlugin()?.openAccessibilitySettings().catch(() => onToast('无法打开系统无障碍设置，请手动前往系统设置'));
                  }}
                >
                  <Accessibility size={15} />
                  {accessibilityEnabled ? '管理无障碍服务' : '去开启'}
                </button>
              </div>
              <div className="ai-note">
                <Sparkles size={16} />
                <p>
                  也可以直接使用系统选中文字菜单里的「字里划词」，或分享文字到字里。阅读页内长按选词无需开启此服务，释义会直接展开在段落下方，不遮挡原文。
                </p>
              </div>
            </div>
          </section>
        )}

        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-card-icon icon-ochre">
              <Keyboard size={20} />
            </div>
            <div>
              <h2>桌面划词浮窗</h2>
              <p>在浏览器、PDF、Office 或聊天窗口里选中文字，按下快捷键即可查询。</p>
            </div>
          </div>
          <div className="settings-rows">
            <div className="setting-row shortcut-row">
              <div className="setting-copy">
                <span className="setting-label">全局划词快捷键</span>
                <p>
                  {isDesktop
                    ? '点击右侧按键后直接按下新的组合键；按 Esc 取消录制。需要至少包含 Ctrl / ⌘ 或 Alt。'
                    : '此快捷键在 Windows / Linux 桌面版生效。当前是浏览器预览或移动端，可先在这里查看默认组合。'}
                </p>
              </div>
              <div className="shortcut-control">
                <button
                  type="button"
                  className={`shortcut-recorder ${recording ? 'recording' : ''}`}
                  disabled={!isDesktop}
                  onClick={() => {
                    setShortcutError(null);
                    setRecording(true);
                  }}
                >
                  <Keyboard size={15} />
                  <span>{recording ? '请按下新的快捷键…' : displayShortcut}</span>
                  {recording && <span className="recording-pulse" />}
                </button>
                {shortcutError && <p className="field-error">{shortcutError}</p>}
              </div>
            </div>
            <div className="shortcut-tips">
              <div>
                <span>1</span>
                在任意软件里划选文字（选中后会短暂保留）
              </div>
              <div>
                <span>2</span>
                按 <kbd>{displayShortcut}</kbd> 唤出浮窗，原选区不会被遮挡
              </div>
              <div>
                <span>3</span>
                点击浮窗外或按 Esc 即可收起，继续手头的事
              </div>
            </div>
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-card-icon icon-moss">
              <CloudDownload size={20} />
            </div>
            <div>
              <h2>语境词库自动更新</h2>
              <p>让专业词汇、网络新词和潮流义项保持常新，不需要重装应用。</p>
            </div>
            <div className="settings-head-toggle">
              <Toggle
                checked={draft.autoUpdateLexicon}
                onChange={(next) => updateDraft('autoUpdateLexicon', next)}
                label="开启语境词库自动更新"
              />
            </div>
          </div>
          <div className="settings-rows">
            <div className="setting-row column-on-mobile">
              <div className="setting-copy">
                <label htmlFor="settings-lexicon-feed">词库订阅地址</label>
                <p>填写公开的 lexicon.json 地址（HTTPS）。保存后，自动更新与手动检查都会使用这个地址。</p>
              </div>
              <input
                id="settings-lexicon-feed"
                type="url"
                className="text-input feed-input"
                value={draft.lexiconFeedUrl}
                spellCheck={false}
                placeholder="https://…/lexicon.json"
                onChange={(event) => updateDraft('lexiconFeedUrl', event.target.value)}
              />
            </div>
            <div className="setting-row lexicon-check-row">
              <div className="setting-copy">
                <span className="setting-label">手动检查</span>
                <p>
                  {dirty
                    ? '你修改了词库设置，先保存设置后才能按最新配置检查更新。'
                    : '校验版本与词条结构后合并新义项；网络异常或内容无效时会保留当前词库。'}
                </p>
                {updateMessage && (
                  <div className={`update-message compact tone-${updateMessage.tone}`} role="status">
                    {updateMessage.tone === 'error' || updateMessage.tone === 'warn' ? (
                      <CircleAlert size={15} />
                    ) : (
                      <Check size={15} />
                    )}
                    <span>{updateMessage.text}</span>
                  </div>
                )}
                {lastCheckedAt && !updateMessage && (
                  <p className="last-check-line">上次检查：{new Date(lastCheckedAt).toLocaleString('zh-CN')}</p>
                )}
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={lexicalCheckDisabled}
                title={dirty ? '请先保存设置' : undefined}
                onClick={onCheckUpdate}
              >
                <RefreshCw size={15} className={updating ? 'spin' : ''} />
                {updating ? '正在检查…' : '立即检查更新'}
              </button>
            </div>
          </div>
        </section>

        <section className="settings-card settings-ai-card">
          <div className="settings-card-head">
            <div className="settings-card-icon icon-coral">
              <Bot size={20} />
            </div>
            <div>
              <h2>AI 语境增强 <span className="optional-tag">可选</span></h2>
              <p>使用你自己的 OpenAI 兼容接口，生成更简洁的语境摘要与更自然的翻译。</p>
            </div>
            <div className="settings-head-toggle">
              <Toggle
                checked={draft.ai.enabled}
                onChange={(next) => updateAi('enabled', next)}
                label="开启 AI 语境增强"
              />
            </div>
          </div>
          <div className="settings-rows">
            <div className="ai-fields">
              <div className="field-group wide">
                <label htmlFor="settings-ai-base">API 地址（OpenAI 兼容）</label>
                <input
                  id="settings-ai-base"
                  type="url"
                  className="text-input"
                  value={draft.ai.baseUrl}
                  spellCheck={false}
                  placeholder="https://api.deepseek.com"
                  onChange={(event) => updateAi('baseUrl', event.target.value)}
                />
              </div>
              <div className="field-group">
                <label htmlFor="settings-ai-model">模型名称</label>
                <input
                  id="settings-ai-model"
                  type="text"
                  className="text-input"
                  value={draft.ai.model}
                  spellCheck={false}
                  placeholder="deepseek-chat"
                  onChange={(event) => updateAi('model', event.target.value)}
                />
              </div>
              <div className="field-group">
                <label htmlFor="settings-ai-key">API Key</label>
                <div className="secret-input">
                  <input
                    id="settings-ai-key"
                    type={showKey ? 'text' : 'password'}
                    className="text-input"
                    value={draft.ai.apiKey}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="sk-…"
                    onChange={(event) => updateAi('apiKey', event.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((value) => !value)}
                    aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                    title={showKey ? '隐藏' : '显示'}
                  >
                    {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            </div>
            <div className="ai-note">
              <Sparkles size={16} />
              <p>
                不开启也能正常使用全部基础功能：语境词库、在线词典、百科摘要与多语翻译。
                开启后，密钥只保存在本机设置中，并由你的设备直接请求上面填写的 API 地址；请勿在公共设备上保存密钥。
              </p>
            </div>
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-card-icon icon-neutral">
              <Trash2 size={20} />
            </div>
            <div>
              <h2>数据与缓存</h2>
              <p>管理本机的查询缓存。删除缓存不会影响词库与设置。</p>
            </div>
          </div>
          <div className="settings-rows">
            <div className="setting-row">
              <div className="setting-copy">
                <span className="setting-label">查询缓存</span>
                <p>相同词句与目标语言在 12 小时内再次查询时，会直接使用本机缓存，离线时也能查看之前的结果。</p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-danger-soft"
                onClick={() => {
                  onClearCache();
                  onToast('查询缓存已清除');
                }}
              >
                <Trash2 size={15} />
                清除查询缓存
              </button>
            </div>
          </div>
        </section>
      </div>

      <div className="settings-save-bar">
        <div className="save-bar-info">
          <span className={`save-dot ${dirty ? 'dirty' : ''}`} />
          <span>{dirty ? '有尚未保存的更改' : '所有更改已保存'}</span>
        </div>
        <div className="save-bar-actions">
          <button type="button" className="btn btn-ghost" onClick={restore} disabled={!dirty || saving}>
            <RotateCcw size={15} />
            还原
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={!dirty || saving}>
            {saving ? <RefreshCw size={15} className="spin" /> : <Save size={15} />}
            {saving ? '正在保存…' : '保存设置'}
          </button>
        </div>
      </div>
      {saveError && (
        <div className="settings-save-error" role="alert">
          <CircleAlert size={16} />
          {saveError}
        </div>
      )}
    </div>
  );
}
