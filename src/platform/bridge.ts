import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import { DEFAULT_SETTINGS, sanitizeSettings, saveSettings as saveLocalSettings, loadSettings } from '../core/settings';
import type {
  DesktopBridgeWindow,
  HttpRequest,
  HttpResponse,
  Settings,
} from '../core/types';

declare const window: DesktopBridgeWindow & typeof globalThis;

export interface NativeOverlayPlugin {
  getPendingLookup(): Promise<{ text?: string; context?: string } | null>;
  hide(): Promise<void>;
  openAccessibilitySettings(): Promise<void>;
  isAccessibilityEnabled(): Promise<{ enabled: boolean }>;
  addListener(
    eventName: 'selection',
    listener: (payload: { text?: string; context?: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

let overlayPlugin: NativeOverlayPlugin | null = null;
try {
  overlayPlugin = registerPlugin<NativeOverlayPlugin>('ZiliOverlay');
} catch {
  overlayPlugin = null;
}

export function desktopBridge() {
  return typeof window !== 'undefined' ? window.ziliDesktop : undefined;
}

export function isDesktopRuntime(): boolean {
  return Boolean(desktopBridge());
}

export function runtimePlatform(): 'desktop' | 'android' | 'ios' | 'web' {
  if (isDesktopRuntime()) return 'desktop';
  const platform = Capacitor.getPlatform();
  if (platform === 'android' || platform === 'ios') return platform;
  return 'web';
}

export function isNativeMobile(): boolean {
  return runtimePlatform() === 'android' || runtimePlatform() === 'ios';
}

/** Errors from native bridges arrive as rejected promises with a `.message` field. */
function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error && 'message' in error) return String((error as { message: unknown }).message);
  return String(error);
}

export async function platformHttp(request: HttpRequest): Promise<HttpResponse> {
  const bridge = desktopBridge();
  if (bridge) return bridge.http(request);
  if (!/^https:\/\//i.test(request.url)) {
    throw new Error('仅允许访问 HTTPS 接口');
  }
  if (isNativeMobile()) {
    try {
      let data: unknown;
      if (request.body) {
        try {
          data = JSON.parse(request.body);
        } catch {
          data = request.body;
        }
      }
      const response = await CapacitorHttp.request({
        url: request.url,
        method: request.method ?? 'GET',
        headers: request.headers ?? {},
        data,
        responseType: 'text',
        connectTimeout: request.timeoutMs ?? 8000,
        readTimeout: request.timeoutMs ?? 8000,
      });
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(response.headers ?? {})) headers[key.toLowerCase()] = String(value);
      return {
        status: response.status,
        text: typeof response.data === 'string' ? response.data : JSON.stringify(response.data ?? ''),
        headers,
      };
    } catch (error) {
      throw new Error(errorMessage(error));
    }
  }
  // Browser preview / development: same-origin Vite bridge (see vite.config.ts).
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), request.timeoutMs ?? 8000);
  try {
    const response = await fetch(`/zili-proxy?url=${encodeURIComponent(request.url)}`, {
      method: request.method ?? 'GET',
      headers: request.headers,
      body: request.method === 'POST' ? request.body : undefined,
      signal: controller.signal,
    });
    return { status: response.status, text: await response.text() };
  } finally {
    clearTimeout(timeout);
  }
}

export async function getRuntimeVersion(): Promise<string> {
  try {
    const bridge = desktopBridge();
    if (bridge) return await bridge.getVersion();
  } catch {
    // fall through
  }
  return '0.1.0';
}

export async function readSettings(): Promise<Settings> {
  const bridge = desktopBridge();
  if (bridge) {
    try {
      return sanitizeSettings(await bridge.getSettings());
    } catch {
      return sanitizeSettings(DEFAULT_SETTINGS);
    }
  }
  return loadSettings();
}

export interface SaveResult {
  settings: Settings;
  shortcutError?: string;
}

export async function persistSettings(settings: Settings): Promise<SaveResult> {
  const bridge = desktopBridge();
  if (bridge) {
    try {
      const result = await bridge.saveSettings(settings);
      return { settings: sanitizeSettings(await bridge.getSettings()), shortcutError: result.shortcutError };
    } catch (error) {
      return { settings, shortcutError: errorMessage(error) };
    }
  }
  return { settings: saveLocalSettings(settings) };
}

export async function copyText(text: string): Promise<boolean> {
  const bridge = desktopBridge();
  if (bridge) {
    try {
      await bridge.writeClipboard(text);
      return true;
    } catch {
      return false;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function readClipboardText(): Promise<string> {
  const bridge = desktopBridge();
  if (bridge) {
    try {
      return await bridge.readClipboard();
    } catch {
      return '';
    }
  }
  try {
    return await navigator.clipboard.readText();
  } catch {
    return '';
  }
}

export function openExternal(url: string): void {
  if (!/^https:\/\//i.test(url)) return;
  const bridge = desktopBridge();
  if (bridge) bridge.openExternal(url);
  else window.open(url, '_blank', 'noopener,noreferrer');
}

export function openMainWindow(tab?: string): void {
  desktopBridge()?.openMain(tab);
}

export async function speakText(text: string, locale: string): Promise<boolean> {
  const bridge = desktopBridge();
  if (bridge) {
    try {
      await bridge.speak(text, locale);
      return true;
    } catch {
      // Fall through to Web Speech when the native helper is unavailable.
    }
  }
  try {
    if (typeof window.speechSynthesis === 'undefined') return false;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale;
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export interface OverlayLaunchPayload {
  text: string;
  context?: string;
}

/** Payload delivered through the URL (tests / deep links) or the Android overlay plugin. */
export function parseOverlayQuery(search: string): OverlayLaunchPayload | null {
  const params = new URLSearchParams(search);
  const text = params.get('text');
  if (!text) return null;
  return { text, context: params.get('context') ?? undefined };
}

export async function getPendingOverlayPayload(): Promise<OverlayLaunchPayload | null> {
  if (overlayPlugin && isNativeMobile()) {
    try {
      const pending = await overlayPlugin.getPendingLookup();
      if (pending?.text) return { text: pending.text, context: pending.context };
    } catch {
      // Plugin is not registered on this platform or build.
    }
  }
  return parseOverlayQuery(window.location.search);
}

export function overlayNativePlugin(): NativeOverlayPlugin | null {
  return isNativeMobile() ? overlayPlugin : null;
}

export async function resolveMobileLaunchUrl(): Promise<OverlayLaunchPayload | null> {
  if (!isNativeMobile()) return null;
  try {
    const { App } = await import('@capacitor/app');
    const launch = await App.getLaunchUrl();
    if (!launch?.url) return null;
    const url = new URL(launch.url);
    const text = url.searchParams.get('text');
    if (!text) return null;
    return { text, context: url.searchParams.get('context') ?? undefined };
  } catch {
    return null;
  }
}
