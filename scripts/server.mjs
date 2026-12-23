#!/usr/bin/env node
/**
 * `npm run server`: starts the StyleMe processing server on this PC.
 * First run: creates server/.venv and installs server/requirements.txt (models download on first start).
 * Extra arguments are passed through, e.g. `npm run server -- --quality quality --new-code`.
 */
import { spawnSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'server');
const isWindows = process.platform === 'win32';
const venvPython = join(root, '.venv', isWindows ? 'Scripts/python.exe' : 'bin/python');

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

if (!existsSync(venvPython)) {
  const candidates = isWindows ? ['py', 'python'] : ['python3', 'python'];
  const python = candidates.find((c) => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0);
  if (!python) {
    console.error('Python 3.11+ is needed for the processing server: https://www.python.org/downloads/');
    process.exit(1);
  }
  console.log('Setting up the processing server (one time)…');
  run(python, ['-m', 'venv', '.venv']);
  run(venvPython, ['-m', 'pip', 'install', '--disable-pip-version-check', '-q', '-r', 'requirements.txt']);
}

const child = spawn(venvPython, ['-m', 'styleme_server', ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
});
child.on('exit', (code) => process.exit(code ?? 0));
