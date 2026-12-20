import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
const python =
  process.platform === 'win32'
    ? '../backend/.venv/Scripts/python.exe'
    : '../backend/.venv/bin/python';
execFileSync(
  existsSync(python) ? python : 'python',
  ['../backend/verify_mobile.py', ...process.argv.slice(2)],
  { stdio: 'inherit' },
);
