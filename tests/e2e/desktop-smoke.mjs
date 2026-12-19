/**
 * End-to-end desktop smoke test for Zili Reader.
 *
 * Run after `npm run build`:  npm run test:e2e
 * Requires the Playwright Electron driver (already used for local development).
 * The test uses an isolated userData directory and a local feed server, so it
 * never reads or changes the user's installed settings or lexicon.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const outDir = path.join(root, 'e2e-output');
fs.mkdirSync(outDir, { recursive: true });

const bundled = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data', 'lexicon.json'), 'utf8'));
const remoteTerm = 'chronosentinel';
assert.equal(bundled.entries.some((entry) => entry.term === remoteTerm), false, 'test fixture term must be new');
const versionParts = String(bundled.version).split('.');
versionParts[versionParts.length - 1] = String(Number(versionParts[versionParts.length - 1]) + 1);
const nextVersion = versionParts.join('.');
const feedPack = structuredClone(bundled);
feedPack.version = nextVersion;
feedPack.updatedAt = '2026-12-19';
const template = structuredClone(bundled.entries.find((entry) => entry.term === 'agent') ?? bundled.entries[0]);
template.term = remoteTerm;
template.aliases = [];
template.trending = true;
template.tags = ['更新测试'];
template.brief = '自动更新测试词条：用于确认远程词库能安全地合并到本地。';
template.senses = [{ ...template.senses[0], label: '远程测试义项', keywords: ['更新', '测试', '远程', remoteTerm] }];
feedPack.entries.unshift(template);

const serverRequests = [];
const feedServer = http.createServer((req, res) => {
  serverRequests.push({ url: req.url, at: new Date().toISOString() });
  if (process.env.ZILI_E2E_VERBOSE) console.log(`  [feed] ${req.method} ${req.url}`);
  if (req.url === '/lexicon.json') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(feedPack));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('not found');
});
await new Promise((resolve, reject) => {
  feedServer.once('error', reject);
  feedServer.listen(0, '127.0.0.1', resolve);
});
const feedAddress = feedServer.address();
assert(feedAddress && typeof feedAddress === 'object');
const feedUrl = `http://127.0.0.1:${feedAddress.port}/lexicon.json`;

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'zili-e2e-'));
const steps = [];
const errors = [];
const startedAt = Date.now();
let app = null;

function record(name, detail = {}) {
  steps.push({ name, ms: Date.now() - startedAt, ...detail });
  console.log(`  PASS  ${name}${detail.note ? ` — ${detail.note}` : ''}`);
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function poll(label, fn, { timeout = 45000, interval = 250 } = {}) {
  const deadline = Date.now() + timeout;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await delay(interval);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
}

async function launch() {
  const packagedExecutable = process.env.ZILI_E2E_EXECUTABLE;
  const instance = await electron.launch({
    ...(packagedExecutable ? { executablePath: path.resolve(root, packagedExecutable), args: ['--no-sandbox'] } : { args: ['.', '--no-sandbox'] }),
    cwd: root,
    env: { ...process.env, ZILI_USER_DATA_DIR: userData, ZILI_DISABLE_SHORTCUT: '1', NODE_ENV: 'production' },
    timeout: 60000,
  });
  const page = await instance.firstWindow({ timeout: 60000 });
  page.on('pageerror', (error) => errors.push(`main pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`main console.error: ${message.text()}`);
  });
  await page.locator('.app-shell').waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(900);
  return { instance, page };
}

async function close(instance) {
  if (!instance) return;
  try {
    await Promise.race([instance.close(), delay(8000)]);
  } catch {
    // The process may already be gone.
  }
  try {
    const proc = instance.process();
    if (proc && proc.exitCode === null) proc.kill();
  } catch {
    // ignore cleanup errors
  }
}

async function selectInArticle(page, needle) {
  return page.evaluate((text) => {
    const paragraphs = [...document.querySelectorAll('.article-body .article-block')];
    for (const paragraph of paragraphs) {
      const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const at = node.textContent?.indexOf(text) ?? -1;
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + text.length);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        document.dispatchEvent(new Event('selectionchange'));
        paragraph.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        return { paragraph: paragraph.textContent, selected: selection.toString() };
      }
    }
    throw new Error(`Text not found in article: ${text}`);
  }, needle);
}

async function panelText(page, selector) {
  return (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();
}

try {
  console.log('Zili desktop E2E — isolated profile, local lexicon feed');
  const first = await launch();
  app = first.instance;
  let page = first.page;

  // -----------------------------------------------------------------------
  // 1. Home and in-page desktop selection
  // -----------------------------------------------------------------------
  assert.match(await page.title(), /字里/);
  await page.locator('.article-body').waitFor({ state: 'visible' });
  const articleBefore = await page.locator('.article-body').innerText();
  await page.screenshot({ path: path.join(outDir, 'desktop-e2e-home.png') });
  record('home rendered', { title: await page.title() });

  const selectedAgent = await selectInArticle(page, 'agent');
  assert.equal(selectedAgent.selected, 'agent');
  await page.waitForFunction(() => {
    const el = document.querySelector('aside.result-dock .result-panel');
    if (!el) return false;
    const text = el.textContent ?? '';
    return text.includes('词典释义') && text.includes('智能体') && text.includes('语境');
  }, null, { timeout: 60000 });
  await page.waitForTimeout(350);
  const agentText = await panelText(page, 'aside.result-dock .result-panel');
  assert.match(agentText, /译为简体中文/);
  assert.match(agentText, /AI 智能体|智能体/);
  assert.match(agentText, /词典释义/);
  assert.match(agentText, /有道|Free Dictionary/);
  const layout = await page.evaluate(() => {
    const paragraph = [...document.querySelectorAll('.article-body p')].find((el) => el.textContent?.includes(' AI agent'));
    const dock = document.querySelector('aside.result-dock');
    const panel = dock?.querySelector('.result-panel');
    const resultStyle = panel ? getComputedStyle(panel) : null;
    const rect = (el) => (el ? el.getBoundingClientRect().toJSON() : null);
    return {
      paragraph: rect(paragraph),
      dock: rect(dock),
      panel: rect(panel),
      panelPosition: resultStyle?.position,
      fontFamily: resultStyle?.fontFamily,
      inlineSlotDisplay: getComputedStyle(document.querySelector('.inline-result-slot') ?? document.body).display,
      articleText: document.querySelector('.article-body')?.innerText,
    };
  });
  assert(layout.paragraph && layout.dock, 'paragraph and dock should be measurable');
  assert(layout.dock.left >= layout.paragraph.right - 1, 'desktop result dock must sit outside the article column');
  assert(layout.panel.right <= (await page.evaluate(() => window.innerWidth)) + 1, 'result panel must stay within viewport');
  assert.notEqual(layout.panelPosition, 'fixed');
  assert.match(layout.fontFamily, /Heiti|YaHei|PingFang|Noto Sans|sans-serif/i);
  assert.equal(layout.articleText, articleBefore, 'showing the result must not alter the article text');
  await page.screenshot({ path: path.join(outDir, 'desktop-e2e-selection.png') });
  record('desktop selection lookup works', {
    note: 'agent → 智能体, with Youdao/Free Dictionary + MyMemory translation',
    dockLeft: Math.round(layout.dock.left),
    paragraphRight: Math.round(layout.paragraph.right),
    font: layout.fontFamily.slice(0, 70),
  });

  // -----------------------------------------------------------------------
  // 2. User-selectable target language
  // -----------------------------------------------------------------------
  await page.locator('#reader-target-language').selectOption('ja');
  await poll('target-language toast', async () => (await page.locator('body').innerText()).includes('翻译目标已切换为 日语'));
  await selectInArticle(page, 'prompt');
  await poll('Japanese result panel', async () => {
    const el = page.locator('aside.result-dock .result-panel');
    if (!(await el.isVisible().catch(() => false))) return false;
    const text = await el.innerText();
    return text.includes('prompt') && text.includes('译为日语') && text.includes('语境');
  }, { timeout: 45000 });
  const japaneseText = await panelText(page, 'aside.result-dock .result-panel');
  assert.match(japaneseText, /译为日语/);
  await page.locator('#reader-target-language').selectOption('zh-CN');
  await poll('target-language restored toast', async () => (await page.locator('body').innerText()).includes('翻译目标已切换为 简体中文'));
  record('target language selector updates lookup', { note: 'agent→prompt, zh-CN→ja→zh-CN' });

  // -----------------------------------------------------------------------
  // 3. Configure lexicon feed and install a newer pack (local HTTP fixture)
  // -----------------------------------------------------------------------
  await page.locator('.desktop-nav button', { hasText: '设置' }).click();
  await page.locator('.settings-page').waitFor({ state: 'visible' });
  await page.locator('#settings-lexicon-feed').fill(feedUrl);
  await page.getByRole('button', { name: '保存设置' }).click();
  await poll('server received feed request after save', () => serverRequests.length > 0, { timeout: 30000 });
  await poll('navbar count updates to 84 entries', async () => /84/.test(await page.locator('.desktop-nav button', { hasText: '词库' }).innerText()), { timeout: 30000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, 'desktop-e2e-settings.png') });
  record('settings saved and remote lexicon auto-merged');

  await page.locator('.desktop-nav button', { hasText: '词库' }).click();
  await page.locator('.lexicon-page').waitFor({ state: 'visible' });
  await poll('lexicon overview shows merged pack', async () => {
    const text = await page.locator('.lexicon-page').innerText();
    return text.includes(nextVersion) && text.includes('已加载远程更新包') && text.includes('84');
  }, { timeout: 20000 });
  await page.locator('input[aria-label="搜索词库"]').fill(remoteTerm);
  await page.waitForTimeout(500);
  const lexiconText = (await page.locator('.lexicon-page').innerText()).replace(/\s+/g, ' ');
  assert.match(lexiconText, /chronosentinel/i);
  assert.match(lexiconText, /自动更新测试词条/);
  assert(lexiconText.includes(nextVersion));
  await page.screenshot({ path: path.join(outDir, 'desktop-e2e-lexicon.png') });
  record('new remote entry is browsable', { note: `${remoteTerm} · pack ${nextVersion} · 84 entries`, requests: serverRequests.length });

  // A second manual check stays on the same version and reports up-to-date.
  await page.getByRole('button', { name: '清空搜索' }).click();
  await page.locator('.lexicon-page').getByRole('button', { name: '立即检查更新' }).click();
  await poll('manual duplicate check reports up-to-date', async () => {
    const text = await page.locator('.lexicon-page [role="status"]').allInnerTexts();
    return text.some((line) => line.includes('最新版本'));
  }, { timeout: 20000 });
  record('duplicate update is idempotent', { requests: serverRequests.length });

  // -----------------------------------------------------------------------
  // 4. Floating lookup window (same IPC path as the tray / global shortcut)
  // -----------------------------------------------------------------------
  await page.locator('.desktop-nav button', { hasText: '阅读' }).click();
  await page.locator('.article-body').waitFor({ state: 'visible' });
  await page.evaluate(() => {
    window.ziliDesktop.lookupInApp({
      text: 'agent',
      context: 'An AI agent can plan tasks, call tools and browse the web.',
    });
  });
  let overlay = null;
  await poll('floating overlay window appears', () => {
    overlay = app.windows().find((candidate) => candidate.url().includes('overlay.html')) ?? null;
    return overlay;
  }, { timeout: 15000 });
  assert(overlay, 'overlay page should exist');
  overlay.on('pageerror', (error) => errors.push(`overlay pageerror: ${error.message}`));
  overlay.on('console', (message) => {
    if (message.type() === 'error') errors.push(`overlay console.error: ${message.text()}`);
  });
  await overlay.waitForFunction(() => {
    const panel = document.querySelector('.overlay-shell .result-panel');
    return Boolean(panel && (panel.textContent ?? '').includes('智能体') && (panel.textContent ?? '').includes('词典释义'));
  }, null, { timeout: 60000 });
  await overlay.waitForTimeout(500);
  const overlayText = (await overlay.locator('.overlay-shell').innerText()).replace(/\s+/g, ' ').trim();
  assert.match(overlayText, /字里 · 划词浮窗/);
  assert.match(overlayText, /译为简体中文/);
  assert.match(overlayText, /智能体/);
  const overlayMetrics = await overlay.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
    shellWidth: Math.round(document.querySelector('.overlay-shell')?.getBoundingClientRect().width ?? 0),
  }));
  assert(overlayMetrics.scrollWidth <= overlayMetrics.width + 1, 'overlay must not overflow horizontally');
  const windowStates = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((win) => ({
      title: win.getTitle(),
      visible: win.isVisible(),
      alwaysOnTop: win.isAlwaysOnTop(),
      bounds: win.getBounds(),
      url: win.webContents.getURL(),
    })),
  );
  const overlayState = windowStates.find((state) => state.url.includes('overlay.html'));
  assert(overlayState, 'overlay BrowserWindow should be listed');
  assert.equal(overlayState.visible, true, 'overlay should be shown');
  assert.equal(overlayState.alwaysOnTop, true, 'overlay should stay above other windows');
  await overlay.screenshot({ path: path.join(outDir, 'desktop-e2e-overlay.png') });
  await overlay.evaluate(() => window.ziliDesktop.hideOverlay());
  await poll('overlay hides on request', async () => {
    const state = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((win) => ({ url: win.webContents.getURL(), visible: win.isVisible() })));
    return state.some((item) => item.url.includes('overlay.html') && item.visible === false);
  }, { timeout: 5000 });
  record('floating overlay lookup and hide', {
    note: 'always-on-top frameless window',
    window: overlayMetrics,
    bounds: overlayState.bounds,
  });

  // -----------------------------------------------------------------------
  // 5. Narrow layout: inline result below the paragraph, no overlap
  // -----------------------------------------------------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  // A real reader scrolls to the passage before selecting it. Close the earlier
  // desktop query first so this exercises a fresh selection in the narrow layout.
  await page.evaluate(() => {
    document.querySelector('.inline-result-slot .inline-result-bar button')?.click();
  });
  await page.waitForTimeout(250);
  await page.locator('.article-body p', { hasText: 'prompt' }).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const selectedPrompt = await selectInArticle(page, 'prompt');
  assert.equal(selectedPrompt.selected, 'prompt');
  try {
    await poll('inline panel under paragraph', async () => {
      const slot = page.locator('.inline-result-slot .result-panel');
      if (!(await slot.isVisible().catch(() => false))) return false;
      const text = await slot.innerText();
      return text.includes('prompt') && text.includes('语境') && text.includes('译为简体中文');
    }, { timeout: 15000 });
  } catch (inlineError) {
    const diagnostic = await page.evaluate(() => {
      const inlineSlot = document.querySelector('.inline-result-slot');
      const panel = inlineSlot?.querySelector('.result-panel');
      const dockPanel = document.querySelector('.result-dock .result-panel');
      const rect = (el) => (el ? el.getBoundingClientRect().toJSON() : null);
      return {
        inlineSlotHtml: inlineSlot?.outerHTML.slice(0, 1600) ?? null,
        inlinePanel: panel ? { rect: rect(panel), display: getComputedStyle(panel).display, text: panel.innerText.slice(0, 500) } : null,
        dockPanel: dockPanel ? { text: dockPanel.innerText.slice(0, 500), display: getComputedStyle(dockPanel).display } : null,
        selection: window.getSelection()?.toString(),
        mobileDock: document.querySelector('.mobile-dock')?.innerText.slice(0, 300),
      };
    });
    console.error('INLINE DIAGNOSTIC', JSON.stringify(diagnostic, null, 2));
    throw inlineError;
  }
  const inlineMetrics = await page.evaluate(() => {
    const paragraphs = [...document.querySelectorAll('.article-body p')];
    const paragraph = paragraphs.find((el) => el.textContent?.includes('prompt'));
    const slot = paragraph?.nextElementSibling;
    const panel = slot?.querySelector('.result-panel');
    const rect = (el) => (el ? el.getBoundingClientRect().toJSON() : null);
    return {
      isInlineSlot: Boolean(slot?.classList.contains('inline-result-slot')),
      paragraph: rect(paragraph),
      slot: rect(slot),
      panel: rect(panel),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      dockDisplay: getComputedStyle(document.querySelector('aside.result-dock') ?? document.body).display,
      panelFont: panel ? getComputedStyle(panel).fontFamily : '',
      queryFontSize: panel ? getComputedStyle(panel.querySelector('.result-query') ?? panel).fontSize : '',
    };
  });
  assert.equal(inlineMetrics.isInlineSlot, true);
  assert(inlineMetrics.paragraph && inlineMetrics.slot && inlineMetrics.panel);
  assert(inlineMetrics.slot.top >= inlineMetrics.paragraph.bottom - 1, 'inline result must start below the selected paragraph');
  assert(inlineMetrics.slot.left >= -1 && inlineMetrics.slot.right <= inlineMetrics.viewport.width + 1, 'inline result must fit the narrow viewport');
  assert.equal(inlineMetrics.dockDisplay, 'none', 'desktop dock should be hidden in narrow layout');
  assert.match(inlineMetrics.panelFont, /Heiti|YaHei|PingFang|Noto Sans|sans-serif/i);
  await page.locator('.inline-result-slot').scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(outDir, 'desktop-e2e-narrow.png') });
  record('narrow layout shows inline result without covering source', {
    paragraphBottom: Math.round(inlineMetrics.paragraph.bottom),
    slotTop: Math.round(inlineMetrics.slot.top),
    slotWidth: Math.round(inlineMetrics.slot.width),
    viewportWidth: inlineMetrics.viewport.width,
  });

  // -----------------------------------------------------------------------
  // 6. Restart: settings and downloaded lexicon persist
  // -----------------------------------------------------------------------
  await close(app);
  app = null;
  await delay(500);
  const second = await launch();
  app = second.instance;
  page = second.page;
  const persisted = await page.evaluate(async () => {
    const settings = await window.ziliDesktop.getSettings();
    return {
      feed: settings.lexiconFeedUrl,
      targetLang: settings.targetLang,
      autoUpdate: settings.autoUpdateLexicon,
      cachedPack: localStorage.getItem('zili.lexicon.pack.v1'),
      cachedVersion: JSON.parse(localStorage.getItem('zili.lexicon.pack.v1') ?? '{}').version,
    };
  });
  assert.equal(persisted.feed, feedUrl);
  assert.equal(persisted.targetLang, 'zh-CN');
  assert.equal(persisted.cachedVersion, nextVersion);
  await poll('relaunch keeps 84 entries in navbar', async () => /84/.test(await page.locator('.desktop-nav button', { hasText: '词库' }).innerText()), { timeout: 15000 });
  await page.locator('.desktop-nav button', { hasText: '词库' }).click();
  await page.locator('.lexicon-page').waitFor({ state: 'visible' });
  await poll('relaunch shows installed remote pack', async () => {
    const text = await page.locator('.lexicon-page').innerText();
    return text.includes(nextVersion) && text.includes('已加载远程更新包');
  }, { timeout: 15000 });
  await page.screenshot({ path: path.join(outDir, 'desktop-e2e-restart.png') });
  record('settings and lexicon survive restart', { version: persisted.cachedVersion, feedRequests: serverRequests.length });

  if (errors.length) {
    console.warn('Renderer errors seen during E2E:\n' + errors.join('\n'));
  }
  const report = {
    ok: true,
    at: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    bundledVersion: bundled.version,
    remoteVersion: nextVersion,
    remoteTerm,
    feedRequests: serverRequests.length,
    steps,
    rendererErrors: errors,
    screenshots: ['desktop-e2e-home.png', 'desktop-e2e-selection.png', 'desktop-e2e-settings.png', 'desktop-e2e-lexicon.png', 'desktop-e2e-overlay.png', 'desktop-e2e-narrow.png', 'desktop-e2e-restart.png'],
  };
  fs.writeFileSync(path.join(outDir, 'desktop-e2e-report.json'), JSON.stringify(report, null, 2));
  console.log(`\nDesktop E2E passed: ${steps.length} checks in ${Math.round((Date.now() - startedAt) / 1000)}s.`);
} catch (error) {
  console.error('\nDesktop E2E FAILED:', error);
  try {
    const active = app?.windows?.().find((candidate) => !candidate.isClosed());
    if (active) await active.screenshot({ path: path.join(outDir, 'desktop-e2e-failure.png') });
  } catch {
    // ignore screenshot failure
  }
  fs.writeFileSync(path.join(outDir, 'desktop-e2e-report.json'), JSON.stringify({
    ok: false,
    at: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    error: error instanceof Error ? error.stack : String(error),
    steps,
    feedRequests: serverRequests,
    rendererErrors: errors,
  }, null, 2));
  process.exitCode = 1;
} finally {
  await close(app);
  await new Promise((resolve) => feedServer.close(resolve));
  try {
    fs.rmSync(userData, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup of the isolated profile.
  }
}
