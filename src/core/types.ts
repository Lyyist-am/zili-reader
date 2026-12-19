export type Domain =
  | 'ai'
  | 'tech'
  | 'medicine'
  | 'law'
  | 'finance'
  | 'internet'
  | 'gaming'
  | 'academic'
  | 'everyday';

export interface LexiconSense {
  domain: Domain;
  label: string;
  meaning: string;
  keywords?: string[];
  note?: string;
  example?: string;
}

export interface LexiconEntry {
  term: string;
  aliases?: string[];
  language?: string;
  phonetic?: string;
  brief: string;
  tags?: string[];
  trending?: boolean;
  addedAt?: string;
  senses: LexiconSense[];
}

export interface LexiconPack {
  schemaVersion: 1;
  version: string;
  updatedAt: string;
  entries: LexiconEntry[];
}

export interface Definition {
  partOfSpeech?: string;
  meaning: string;
  language?: string;
  source: string;
  example?: string;
}

export interface SourceRef {
  name: string;
  url?: string;
}

export interface LexiconHit {
  term: string;
  matchedText: string;
  entry: LexiconEntry;
  sense: LexiconSense;
  otherSenses: LexiconSense[];
  domain: Domain;
}

export type MatchMode = 'term' | 'passage';

export interface LookupResult {
  id: string;
  query: string;
  mode: MatchMode;
  sourceLang: string;
  detectedLanguage: string;
  targetLang: string;
  phonetic?: string;
  summary?: string;
  summaryIsFallback?: boolean;
  translation?: string;
  definitions: Definition[];
  contextHit?: LexiconHit;
  lexiconMatches: LexiconHit[];
  contextNote?: string;
  sources: SourceRef[];
  providers: string[];
  warnings: string[];
  aiEnhanced: boolean;
  cached: boolean;
  createdAt: number;
  contextUsed?: string;
}

export interface AiSettings {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface Settings {
  targetLang: string;
  sourceLang: string;
  shortcut: string;
  autoCopy: boolean;
  autoUpdateLexicon: boolean;
  lexiconFeedUrl: string;
  autoHideSeconds: number;
  ai: AiSettings;
  onboardingDone?: boolean;
}

export interface LookupRequest {
  text: string;
  context?: string;
  targetLang?: string;
  sourceLang?: string;
  settings?: Pick<Settings, 'ai'>;
  bypassCache?: boolean;
}

export interface HttpRequest {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export interface HttpResponse {
  status: number;
  text: string;
  headers?: Record<string, string>;
}

export type HttpFn = (request: HttpRequest) => Promise<HttpResponse>;

export interface DesktopPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  displayId?: string;
  originY?: number;
  originBottom?: number;
}

export interface DesktopLookupPayload {
  text: string;
  context?: string;
}

export interface DesktopBridge {
  platform: string;
  versions: { electron: string; chrome: string; node: string };
  http(request: HttpRequest): Promise<HttpResponse>;
  onLookup(callback: (payload: DesktopLookupPayload) => void): () => void;
  overlayReady(): void;
  setOverlayHeight(height: number): void;
  hideOverlay(): void;
  openMain(tab?: string): void;
  openExternal(url: string): void;
  readClipboard(): Promise<string>;
  writeClipboard(text: string): Promise<void>;
  speak(text: string, locale: string): Promise<void>;
  getSettings(): Promise<Partial<Settings>>;
  saveSettings(settings: Partial<Settings>): Promise<{ ok: boolean; shortcutError?: string }>;
  setShortcut(accelerator: string): Promise<{ ok: boolean; error?: string }>;
  lookupInApp(payload: DesktopLookupPayload): void;
  captureClipboard?(): Promise<string>;
  /** Optional push channel from the system tray / floating overlay to switch tabs. */
  onNavigate?(callback: (tab: string) => void): () => void;
  getVersion(): Promise<string>;
}

export interface DesktopBridgeWindow extends Window {
  ziliDesktop?: DesktopBridge;
}
