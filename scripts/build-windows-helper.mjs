import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// A tiny helper that sends Ctrl+C to the foreground window. It makes global
// selection capture noticeably faster than launching PowerShell each time.
// It is optional: the Electron app falls back to PowerShell when it is absent.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'native', 'windows', 'ZiliSelection.cs');
const outDir = path.join(root, 'resources', 'win');
const output = path.join(outDir, 'ZiliSelection.exe');

if (process.platform !== 'win32') {
  console.log('Skipping the Windows selection helper on non-Windows.');
  process.exit(0);
}

const candidates = [
  path.join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  path.join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
];
const csc = candidates.find((candidate) => existsSync(candidate));
if (!csc) {
  console.warn('csc.exe was not found; the app will fall back to PowerShell for global selection capture.');
  process.exit(0);
}

mkdirSync(outDir, { recursive: true });
const result = spawnSync(
  csc,
  ['/nologo', '/optimize+', '/target:winexe', `/out:${output}`, source],
  { encoding: 'utf8', windowsHide: true },
);
if (result.status !== 0) {
  console.warn('Could not compile ZiliSelection.exe; PowerShell fallback will be used.');
  console.warn(result.stdout || '', result.stderr || '');
  process.exit(0);
}
console.log(`Selection helper built: ${path.relative(root, output)}`);
