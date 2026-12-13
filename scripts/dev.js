const { spawn } = require('node:child_process');
const path = require('node:path');

const isWin = process.platform === 'win32';
const npmBin = isWin ? 'npm.cmd' : 'npm';

function launch(label, cwd, args) {
  const child = spawn(npmBin, args, {
    cwd,
    stdio: 'inherit',
    shell: isWin
  });
  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${label}] exited with code ${code}`);
    }
  });
  return child;
}

const rootDir = path.resolve(__dirname, '..');
console.log('Starting Job Verify AI (Backend API + Frontend Vite)...');
const backend = launch('backend', path.join(rootDir, 'backend'), ['run', 'dev']);
const frontend = launch('frontend', path.join(rootDir, 'frontend'), ['run', 'dev']);

function shutdown() {
  backend.kill();
  frontend.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
