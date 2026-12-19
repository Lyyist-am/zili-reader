import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type {
  DesktopBridge,
  DesktopLookupPayload,
  HttpRequest,
  HttpResponse,
  Settings,
} from '../src/core/types';

type Envelope<T> = { ok: true; value: T } | { ok: false; error: string };

async function invokeHttp(request: HttpRequest): Promise<HttpResponse> {
  const result = (await ipcRenderer.invoke('zili:http', request)) as Envelope<HttpResponse>;
  if (!result.ok) throw new Error(result.error || '网络请求失败');
  return result.value;
}

const api: DesktopBridge & {
  onNavigate(callback: (tab: string) => void): () => void;
} = {
  platform: process.platform,
  versions: {
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    node: process.versions.node ?? '',
  },
  http: invokeHttp,
  onLookup(callback: (payload: DesktopLookupPayload) => void): () => void {
    const listener = (_event: IpcRendererEvent, payload: DesktopLookupPayload) => callback(payload);
    ipcRenderer.on('zili:overlay-lookup', listener);
    return () => ipcRenderer.removeListener('zili:overlay-lookup', listener);
  },
  onNavigate(callback: (tab: string) => void): () => void {
    const listener = (_event: IpcRendererEvent, tab: string) => callback(tab);
    ipcRenderer.on('zili:navigate', listener);
    return () => ipcRenderer.removeListener('zili:navigate', listener);
  },
  overlayReady(): void {
    ipcRenderer.send('zili:overlay-ready');
  },
  setOverlayHeight(height: number): void {
    ipcRenderer.send('zili:overlay-height', height);
  },
  hideOverlay(): void {
    ipcRenderer.send('zili:overlay-hide');
  },
  openMain(tab?: string): void {
    ipcRenderer.send('zili:open-main', tab);
  },
  openExternal(url: string): void {
    ipcRenderer.send('zili:open-external', url);
  },
  readClipboard(): Promise<string> {
    return ipcRenderer.invoke('zili:read-clipboard') as Promise<string>;
  },
  writeClipboard(text: string): Promise<void> {
    return ipcRenderer.invoke('zili:write-clipboard', text) as Promise<void>;
  },
  speak(text: string, locale: string): Promise<void> {
    return ipcRenderer.invoke('zili:speak', { text, locale }) as Promise<void>;
  },
  getSettings(): Promise<Partial<Settings>> {
    return ipcRenderer.invoke('zili:get-settings') as Promise<Partial<Settings>>;
  },
  saveSettings(settings: Partial<Settings>): Promise<{ ok: boolean; shortcutError?: string }> {
    return ipcRenderer.invoke('zili:save-settings', settings) as Promise<{
      ok: boolean;
      shortcutError?: string;
    }>;
  },
  setShortcut(accelerator: string): Promise<{ ok: boolean; error?: string }> {
    return ipcRenderer.invoke('zili:set-shortcut', accelerator) as Promise<{
      ok: boolean;
      error?: string;
    }>;
  },
  lookupInApp(payload: DesktopLookupPayload): void {
    ipcRenderer.send('zili:lookup-in-app', payload);
  },
  captureClipboard(): Promise<string> {
    return ipcRenderer.invoke('zili:capture-clipboard') as Promise<string>;
  },
  getVersion(): Promise<string> {
    return ipcRenderer.invoke('zili:get-version') as Promise<string>;
  },
};

contextBridge.exposeInMainWorld('ziliDesktop', api);
