import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  screen,
  shell,
  Tray,
  type NativeImage,
} from 'electron';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { safeParseJson } from '../src/core/json';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/core/settings';
import type {
  DesktopLookupPayload,
  HttpRequest,
  HttpResponse,
  Settings,
} from '../src/core/types';

const APP_ID = 'com.zili.reader';
const OVERLAY_WIDTH = 428;
const OVERLAY_MIN_HEIGHT = 200;
const OVERLAY_MAX_HEIGHT = 820;
const MAX_HTTP_RESPONSE_BYTES = 2_000_000;
const ALLOWED_TABS = new Set(['reader', 'lexicon', 'settings']);

// Keep tests and portable installs away from a real user's profile when requested.
if (process.env.ZILI_USER_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.ZILI_USER_DATA_DIR));
}

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let overlayRendererReady = false;
let pendingOverlayPayload: DesktopLookupPayload | null = null;
let overlayAnchor = { x: 0, y: 0 };
let tray: Tray | null = null;
let currentSettings: Settings = sanitizeSettings(DEFAULT_SETTINGS);
let shortcutRegistered = false;
let startupShortcutError: string | undefined;
let isQuitting = false;
let captureBusy = false;
let trayHintShown = false;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => openMain());
  app.whenReady().then(onReady).catch((error) => {
    dialog.showErrorBox('字里启动失败', error instanceof Error ? error.message : String(error));
    app.quit();
  });
}

function isDevServer(): boolean {
  return Boolean(devServerUrl());
}

function devServerUrl(): string | undefined {
  const raw = process.env.VITE_DEV_SERVER_URL || process.env.ZILI_DEV_SERVER_URL;
  return raw ? raw.replace(/\/+$/, '') : undefined;
}

function pageUrl(page: 'index.html' | 'overlay.html'): string {
  const dev = devServerUrl();
  if (dev) return `${dev}/${page === 'index.html' ? '' : page}`;
  return pathToFileURL(path.join(app.getAppPath(), 'dist', 'renderer', page)).toString();
}

function resourcePath(...parts: string[]): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, ...parts)
    : path.join(app.getAppPath(), 'build', ...parts);
}

function iconPath(kind: 'png' | 'ico'): string {
  if (app.isPackaged) return path.join(process.resourcesPath, kind === 'ico' ? 'icon.ico' : 'icon.png');
  return path.join(app.getAppPath(), 'build', kind === 'ico' ? 'icon.ico' : 'icon.png');
}

function settingsFile(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

async function onReady(): Promise<void> {
  app.setAppUserModelId(APP_ID);
  loadSettingsFromDisk();
  registerIpc();
  registerShortcutFor(currentSettings.shortcut);
  createMainWindow();
  createTray();

  app.on('activate', () => openMain());
  if (startupShortcutError) {
    setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      void dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: '划词快捷键未生效',
        message: `无法注册全局快捷键「${currentSettings.shortcut}」`,
        detail: `${startupShortcutError}\n\n可能是被其他程序占用，请打开「设置」更换快捷键。应用内的划选查询不受影响。`,
        buttons: ['知道了'],
      });
    }, 700);
  }
}

function loadSettingsFromDisk(): void {
  try {
    const raw = safeParseJson<unknown>(readFileSync(settingsFile(), 'utf8'), {});
    currentSettings = sanitizeSettings(raw);
  } catch {
    currentSettings = sanitizeSettings(DEFAULT_SETTINGS);
  }
}

function saveSettingsToDisk(): void {
  try {
    mkdirSync(path.dirname(settingsFile()), { recursive: true });
    const target = settingsFile();
    const temp = `${target}.tmp`;
    writeFileSync(temp, JSON.stringify(currentSettings, null, 2), 'utf8');
    renameSync(temp, target);
  } catch (error) {
    console.warn('[zili] 无法保存设置：', error);
  }
}

function tryRegisterShortcut(accelerator: string): { ok: boolean; error?: string } {
  if (process.env.ZILI_DISABLE_SHORTCUT === '1') return { ok: true };
  try {
    const registered = globalShortcut.register(accelerator, () => {
      void captureSelectionAndShowOverlay();
    });
    if (!registered) {
      return {
        ok: false,
        error: `快捷键「${accelerator}」已被系统或其他程序占用。`,
      };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : '快捷键格式无效。',
    };
  }
}

function registerShortcutFor(accelerator: string): { ok: boolean; error?: string } {
  const result = tryRegisterShortcut(accelerator);
  shortcutRegistered = result.ok;
  if (!result.ok) startupShortcutError = result.error;
  return result;
}

function applySettings(raw: Partial<Settings> | undefined): { ok: boolean; shortcutError?: string } {
  const next = sanitizeSettings({ ...currentSettings, ...(raw ?? {}) }, currentSettings);
  let shortcutError: string | undefined;
  if (next.shortcut !== currentSettings.shortcut || !shortcutRegistered) {
    const previous = currentSettings.shortcut;
    const result = tryRegisterShortcut(next.shortcut);
    if (result.ok) {
      if (shortcutRegistered && previous !== next.shortcut) {
        try {
          globalShortcut.unregister(previous);
        } catch {
          // The old accelerator may already be gone.
        }
      }
      shortcutRegistered = true;
      startupShortcutError = undefined;
    } else {
      // Never discard a working old shortcut when the new one cannot be registered.
      next.shortcut = previous;
      shortcutError = result.error;
    }
  }
  currentSettings = next;
  saveSettingsToDisk();
  return { ok: true, shortcutError };
}

function createTray(): void {
  if (tray) return;
  const trayIconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(app.getAppPath(), 'build', 'icon.ico');
  const fallbackPng = iconPath('png');
  let image = nativeImage.createFromPath(existsSync(trayIconPath) ? trayIconPath : fallbackPng);
  if (process.platform !== 'win32' && !image.isEmpty()) image = image.resize({ width: 20, height: 20 });
  if (image.isEmpty()) return;
  try {
    tray = new Tray(image);
    tray.setToolTip('字里 Zili · 划词释义与翻译');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '打开字里', click: () => openMain('reader') },
        { label: '划词查询（读取当前选区）', click: () => void captureSelectionAndShowOverlay() },
        { type: 'separator' },
        { label: '语境词库', click: () => openMain('lexicon') },
        { label: '设置', click: () => openMain('settings') },
        { type: 'separator' },
        {
          label: '退出字里',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ]),
    );
    tray.on('click', () => openMain('reader'));
    tray.on('double-click', () => openMain('reader'));
  } catch (error) {
    tray = null;
    console.warn('[zili] 无法创建系统托盘：', error);
  }
}

function createMainWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
  const window = new BrowserWindow({
    width: 1420,
    height: 940,
    minWidth: 920,
    minHeight: 640,
    show: false,
    frame: true,
    title: '字里 Zili · 把语境还给词语',
    backgroundColor: '#f3efe5',
    autoHideMenuBar: true,
    icon: iconPath(process.platform === 'win32' ? 'ico' : 'png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  mainWindow = window;
  window.setMenuBarVisibility(false);
  window.once('ready-to-show', () => {
    if (!window.isDestroyed()) window.show();
  });
  window.on('close', (event) => {
    if (isQuitting || !tray) return;
    event.preventDefault();
    window.hide();
    if (!trayHintShown && process.platform === 'win32') {
      trayHintShown = true;
      try {
        tray.displayBalloon({
          title: '字里仍在后台陪你阅读',
          content: `选中文字后按 ${currentSettings.shortcut} 即可查询。右键托盘图标可退出。`,
          iconType: 'info',
        });
      } catch {
        // Balloons are best-effort.
      }
    }
  });
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null;
  });
  hardenWindow(window);
  void window.loadURL(pageUrl('index.html'));
  return window;
}

function createOverlayWindow(): BrowserWindow {
  if (overlayWindow && !overlayWindow.isDestroyed()) return overlayWindow;
  overlayRendererReady = false;
  const window = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height: 480,
    minWidth: OVERLAY_WIDTH,
    maxWidth: OVERLAY_WIDTH,
    minHeight: OVERLAY_MIN_HEIGHT,
    maxHeight: OVERLAY_MAX_HEIGHT,
    show: false,
    frame: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: true,
    title: '字里 · 划词浮窗',
    backgroundColor: '#f7f3eb',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  overlayWindow = window;
  window.setAlwaysOnTop(true, 'floating');
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  window.setMenuBarVisibility(false);
  window.on('closed', () => {
    if (overlayWindow === window) {
      overlayWindow = null;
      overlayRendererReady = false;
    }
  });
  window.on('blur', () => {
    // An overlay is an ephemeral tool; clicking elsewhere should dismiss it.
    if (overlayWindow === window && !window.isDestroyed()) {
      // Only auto-hide on blur when it is actually visible to the user.
      if (window.isVisible()) window.hide();
    }
  });
  hardenWindow(window);
  void window.loadURL(pageUrl('overlay.html'));
  return window;
}

function hardenWindow(window: BrowserWindow): void {
  const contents = window.webContents;
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    const allowedFile = url.startsWith(pageUrl('index.html')) || url.startsWith(pageUrl('overlay.html'));
    const dev = devServerUrl();
    const allowedDev = Boolean(dev && url.startsWith(dev));
    if (!allowedFile && !allowedDev) event.preventDefault();
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
}

function openMain(tab?: string): void {
  const window = mainWindow && !mainWindow.isDestroyed() ? mainWindow : createMainWindow();
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  if (tab && ALLOWED_TABS.has(tab)) {
    const send = () => {
      if (!window.isDestroyed()) window.webContents.send('zili:navigate', tab);
    };
    if (window.webContents.isLoading()) window.webContents.once('did-finish-load', send);
    else send();
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function overlayBoundsFor(requestedHeight: number): Electron.Rectangle {
  const display = screen.getDisplayNearestPoint(overlayAnchor);
  const area = display.workArea;
  const width = OVERLAY_WIDTH;
  const height = clamp(Math.round(requestedHeight), OVERLAY_MIN_HEIGHT, Math.min(OVERLAY_MAX_HEIGHT, area.height - 16));
  const margin = 8;
  const gapX = 26;
  const gapY = 34;
  let x = overlayAnchor.x + gapX;
  if (x + width > area.x + area.width - margin) x = overlayAnchor.x - width - gapX;
  x = clamp(x, area.x + margin, area.x + area.width - width - margin);
  let y = overlayAnchor.y + gapY;
  if (y + height > area.y + area.height - margin) {
    const above = overlayAnchor.y - height - gapY;
    y = above >= area.y + margin ? above : area.y + area.height - height - margin;
  }
  y = clamp(y, area.y + margin, area.y + area.height - height - margin);
  return { x: Math.round(x), y: Math.round(y), width, height };
}

function deliverOverlay(payload: DesktopLookupPayload): void {
  if (!overlayWindow || overlayWindow.isDestroyed() || !overlayRendererReady) {
    pendingOverlayPayload = payload;
    return;
  }
  pendingOverlayPayload = null;
  const bounds = overlayWindow.getBounds();
  overlayWindow.setBounds(overlayBoundsFor(bounds.height));
  overlayWindow.webContents.send('zili:overlay-lookup', payload);
  overlayWindow.showInactive();
  overlayWindow.moveTop();
}

function showOverlay(payload: DesktopLookupPayload): void {
  overlayAnchor = screen.getCursorScreenPoint();
  pendingOverlayPayload = payload;
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    createOverlayWindow();
    return;
  }
  if (overlayRendererReady) deliverOverlay(payload);
}

function hideOverlay(): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.hide();
}

// ---------------------------------------------------------------------------
// Selection capture. A global shortcut receives no text from the OS, so we
// snapshot the clipboard, copy the focused app's current selection, read it,
// and immediately restore the user's clipboard.
// ---------------------------------------------------------------------------

interface ClipboardSnapshot {
  text: string;
  html: string;
  rtf: string;
  bookmark: Electron.ReadBookmark | undefined;
  image: NativeImage | undefined;
}

function snapshotClipboard(): ClipboardSnapshot {
  let bookmark: Electron.ReadBookmark | undefined;
  try {
    const candidate = clipboard.readBookmark();
    if (candidate.title || candidate.url) bookmark = candidate;
  } catch {
    bookmark = undefined;
  }
  return {
    text: clipboard.readText(),
    html: clipboard.readHTML(),
    rtf: clipboard.readRTF(),
    bookmark,
    image: clipboard.readImage(),
  };
}

function restoreClipboard(snapshot: ClipboardSnapshot): void {
  try {
    const data: Electron.Data = {};
    if (snapshot.text) data.text = snapshot.text;
    if (snapshot.html) data.html = snapshot.html;
    if (snapshot.rtf) data.rtf = snapshot.rtf;
    // Clipboard data uses `bookmark` for the URL title and `text` for the URL.
    // readBookmark() exposes the pair under different key names.
    if (snapshot.bookmark) {
      if (snapshot.bookmark.url) data.text = snapshot.bookmark.url;
      if (snapshot.bookmark.title) data.bookmark = snapshot.bookmark.title;
    }
    if (snapshot.image && !snapshot.image.isEmpty()) data.image = snapshot.image;
    if (Object.keys(data).length === 0) clipboard.clear();
    else clipboard.write(data);
  } catch {
    try {
      clipboard.clear();
      if (snapshot.text) clipboard.writeText(snapshot.text);
    } catch {
      // Best effort: never break the lookup because of an exotic clipboard format.
    }
  }
}

function runCommand(command: string, args: string[], timeoutMs = 1800): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    let child;
    try {
      child = spawn(command, args, { windowsHide: true, stdio: 'ignore' });
    } catch {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      finish(false);
    }, timeoutMs);
    child.once('error', () => {
      clearTimeout(timer);
      finish(false);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      finish(code === 0);
    });
  });
}

function selectionHelperPath(): string | null {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, 'native', 'ZiliSelection.exe')]
    : [path.join(app.getAppPath(), 'resources', 'win', 'ZiliSelection.exe')];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

async function injectCopyKeystroke(): Promise<boolean> {
  if (process.platform === 'win32') {
    const helper = selectionHelperPath();
    if (helper) {
      const ok = await runCommand(helper, [], 1200);
      if (ok) return true;
    }
    return runCommand(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-Command',
        "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^c')",
      ],
      2400,
    );
  }
  if (process.platform === 'darwin') {
    return runCommand(
      'osascript',
      ['-e', 'tell application "System Events" to keystroke "c" using command down'],
      1800,
    );
  }
  // Linux / BSD: X11 first, Wayland (wtype) second. If neither is installed,
  // captureSelection falls back to text already on the clipboard.
  if (await runCommand('xdotool', ['key', '--clearmodifiers', 'ctrl+c'], 1600)) return true;
  return runCommand('wtype', ['-M', 'ctrl', 'c', '-m', 'ctrl'], 1600);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface SelectionCapture {
  text: string;
  usedClipboardFallback: boolean;
}

async function captureSelectionText(): Promise<SelectionCapture> {
  const snapshot = snapshotClipboard();
  const sentinel = `__zili_capture_${Date.now()}_${Math.random().toString(36).slice(2)}__`;
  let captured = '';
  let injected = false;
  try {
    clipboard.writeText(sentinel);
    injected = await injectCopyKeystroke();
    if (injected) {
      const deadline = Date.now() + 700;
      while (Date.now() < deadline) {
        await sleep(25);
        const value = clipboard.readText();
        if (value && value !== sentinel) {
          captured = value;
          break;
        }
      }
    }
  } finally {
    // If copying is unsupported or fails, previously copied text is a graceful fallback.
    const previousText = snapshot.text;
    restoreClipboard(snapshot);
    if (!captured && !injected && previousText) captured = previousText;
  }
  return { text: captured.trim(), usedClipboardFallback: !injected && Boolean(captured) };
}

async function captureSelectionAndShowOverlay(): Promise<void> {
  if (captureBusy) return;
  captureBusy = true;
  try {
    const { text } = await captureSelectionText();
    showOverlay({ text });
  } catch (error) {
    console.warn('[zili] 读取选区失败：', error);
    showOverlay({ text: '' });
  } finally {
    captureBusy = false;
  }
}

// ---------------------------------------------------------------------------
// HTTP bridge. The renderer only ever talks to HTTPS services (plus loopback
// HTTP for a user's local model), so direct file access and intranet SSRF are
// not reachable through this channel.
// ---------------------------------------------------------------------------

function isAllowedHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:') return true;
    if (url.protocol === 'http:') {
      return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(url.hostname);
    }
    return false;
  } catch {
    return false;
  }
}

async function desktopHttp(request: HttpRequest): Promise<HttpResponse> {
  if (!request || typeof request.url !== 'string' || !isAllowedHttpUrl(request.url)) {
    throw new Error('仅允许访问 HTTPS 接口（本机模型可使用 localhost）');
  }
  const method = (request.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'POST') throw new Error('仅支持 GET 与 POST 请求');
  const timeout = clamp(Number(request.timeoutMs) || 8000, 1000, 30000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const headers: Record<string, string> = {
      'User-Agent': 'ZiliReader/0.1 (+https://github.com/Lyyist-am/zili-reader)',
    };
    if (request.headers) {
      for (const [key, value] of Object.entries(request.headers)) {
        if (typeof value === 'string') headers[key] = value;
      }
    }
    const response = await net.fetch(request.url, {
      method,
      headers,
      body: method === 'POST' ? (request.body ?? '') : undefined,
      signal: controller.signal,
    });
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_HTTP_RESPONSE_BYTES) throw new Error('接口返回内容过大');
    const responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      responseHeaders[key.toLowerCase()] = value;
    });
    return {
      status: response.status,
      text: new TextDecoder('utf-8').decode(buffer),
      headers: responseHeaders,
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('网络请求超时，请稍后再试');
    throw error instanceof Error ? error : new Error('网络请求失败');
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Read-aloud (optional). Failures reject back to the renderer so it can try
// the browser's Web Speech API instead.
// ---------------------------------------------------------------------------

function speakWithSystem(text: string, locale: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanText = text.trim().slice(0, 1200);
    if (!cleanText) return reject(new Error('没有可朗读的文字'));
    const safeLocale = /^[a-zA-Z-]{2,12}$/.test(locale) ? locale : 'zh-CN';
    let command: string;
    let args: string[];
    if (process.platform === 'win32') {
      const encoded = Buffer.from(cleanText, 'utf8').toString('base64');
      const script = [
        'Add-Type -AssemblyName System.Speech;',
        '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;',
        `$lang = '${safeLocale}';`,
        '$short = $lang.Split("-")[0];',
        '$voice = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -eq $lang -or $_.VoiceInfo.Culture.Name.StartsWith($short) } | Select-Object -First 1;',
        'if ($voice) { $s.SelectVoice($voice.VoiceInfo.Name) };',
        `$t = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'));`,
        '$s.Speak($t);',
      ].join(' ');
      command = 'powershell.exe';
      args = ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script];
    } else if (process.platform === 'darwin') {
      command = 'say';
      args = ['-v', safeLocale, cleanText];
    } else {
      command = 'spd-say';
      args = ['-l', safeLocale, cleanText];
    }
    let child;
    try {
      child = spawn(command, args, { windowsHide: true, stdio: 'ignore' });
    } catch (error) {
      reject(error);
      return;
    }
    let settled = false;
    child.once('spawn', () => {
      if (settled) return;
      settled = true;
      resolve();
    });
    child.once('error', (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
    child.once('exit', (code) => {
      if (code && code !== 0) {
        // It already spawned successfully; the utterance simply ended early.
      }
    });
  });
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? '未知错误');
}

// ---------------------------------------------------------------------------
// IPC surface consumed by electron/preload.ts
// ---------------------------------------------------------------------------

function registerIpc(): void {
  ipcMain.handle('zili:http', async (_event, request: HttpRequest) => {
    try {
      return { ok: true as const, value: await desktopHttp(request) };
    } catch (error) {
      return { ok: false as const, error: toMessage(error) };
    }
  });
  ipcMain.handle('zili:get-settings', () => currentSettings);
  ipcMain.handle('zili:save-settings', (_event, settings: Partial<Settings>) => applySettings(settings));
  ipcMain.handle('zili:set-shortcut', (_event, accelerator: string) => {
    const result = applySettings({ ...currentSettings, shortcut: accelerator });
    return { ok: result.ok && !result.shortcutError, error: result.shortcutError };
  });
  ipcMain.handle('zili:read-clipboard', () => clipboard.readText());
  ipcMain.handle('zili:write-clipboard', (_event, text: string) => {
    clipboard.writeText(typeof text === 'string' ? text : String(text ?? ''));
  });
  ipcMain.handle('zili:speak', async (_event, payload: { text: string; locale: string }) => {
    await speakWithSystem(String(payload?.text ?? ''), String(payload?.locale ?? 'zh-CN'));
  });
  ipcMain.handle('zili:capture-clipboard', () => clipboard.readText());
  ipcMain.handle('zili:get-version', () => app.getVersion());
  ipcMain.on('zili:open-main', (_event, tab?: string) => openMain(tab));
  ipcMain.on('zili:open-external', (_event, url: string) => {
    if (typeof url === 'string' && /^https:\/\//i.test(url)) void shell.openExternal(url);
  });
  ipcMain.on('zili:overlay-ready', () => {
    overlayRendererReady = true;
    if (pendingOverlayPayload !== null) deliverOverlay(pendingOverlayPayload);
  });
  ipcMain.on('zili:overlay-hide', () => hideOverlay());
  ipcMain.on('zili:overlay-height', (_event, height: number) => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    if (typeof height !== 'number' || !Number.isFinite(height)) return;
    const bounds = overlayBoundsFor(height);
    const current = overlayWindow.getBounds();
    if (
      current.x !== bounds.x ||
      current.y !== bounds.y ||
      current.width !== bounds.width ||
      current.height !== bounds.height
    ) {
      overlayWindow.setBounds(bounds);
    }
  });
  ipcMain.on('zili:lookup-in-app', (_event, payload: DesktopLookupPayload) => {
    if (!payload || typeof payload.text !== 'string') return;
    showOverlay({
      text: payload.text.slice(0, 2400),
      context: typeof payload.context === 'string' ? payload.context.slice(0, 6000) : undefined,
    });
  });
}

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  // With a tray the app is a background reading companion. Without a tray,
  // closing the only window should behave like a normal desktop app.
  if (!tray) app.quit();
});
