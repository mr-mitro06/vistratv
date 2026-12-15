import { spawn } from 'node:child_process';

const serverEnv = { ...process.env, PORT: '4174', VISTRA_DEV: '1' };
const server = spawn(process.execPath, ['--experimental-strip-types', 'server/index.ts'], {
  stdio: 'inherit',
  env: serverEnv
});

const viteBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const client = spawn(viteBin, ['vite'], {
  stdio: 'inherit',
  shell: process.platform === 'win32'
});

function shutdown() {
  server.kill();
  client.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.on('exit', (code) => { if (code) process.exit(code); });
client.on('exit', (code) => { if (code) process.exit(code); });
