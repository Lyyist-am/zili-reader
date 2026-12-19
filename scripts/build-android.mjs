#!/usr/bin/env node
// Wrapper around Gradle so Android builds work the same on Windows and Unix.
// Requires JAVA_HOME pointing at JDK 17 or 21 and ANDROID_HOME/ANDROID_SDK_ROOT.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const android = path.join(root, 'android');
const wrapper = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const task = process.argv[2] ?? 'assembleDebug';
const result = spawnSync(wrapper, [task, '--no-daemon'], {
  cwd: android,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: process.env,
});
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
