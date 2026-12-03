#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COMPOSE_FILE = 'docker-compose.deploy.yml';
const STATE_FILE = path.join(os.tmpdir(), 'webedu-demo-tunnel.json');
const LOG_FILE = path.join(os.tmpdir(), 'webedu-demo-tunnel.log');
const DEMO_ACCOUNTS = [
  'superadmin@webedu.vn',
  'admin@webedu.vn',
  'teacher.lan@webedu.vn',
  'active.student@webedu.vn',
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function extractTunnelUrl(text) {
  const match = text.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/i);
  return match ? match[0] : null;
}

function canListen(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once('error', (err) => {
      if (host === '::1' && (err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL')) {
        return resolve(true);
      }
      resolve(false);
    });
    server.listen({ port, host, exclusive: true }, () => {
      server.close(() => resolve(true));
    });
  });
}

export async function findFreePort(startPort, maxTries = 20) {
  for (let p = startPort; p < startPort + maxTries; p += 1) {
    if ((await canListen(p, '127.0.0.1')) && (await canListen(p, '::1'))) {
      return p;
    }
  }
  throw new Error(`Không tìm thấy port trống từ ${startPort}..${startPort + maxTries - 1}`);
}

function killPidIfAlive(pid) {
  if (!pid) return;
  try {
    process.kill(pid);
  } catch (err) {
    if (err?.code !== 'ESRCH') throw err;
  }
}

function cleanupState() {
  if (!fs.existsSync(STATE_FILE)) return;
  try {
    const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    killPidIfAlive(state.pid);
  } catch {
    // Bỏ qua file state hỏng
  }
  fs.rmSync(STATE_FILE, { force: true });
}

function isDockerReady() {
  try {
    execFileSync('docker', ['info'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function hasPrebuiltImages() {
  try {
    const out = execFileSync(
      'docker',
      ['compose', '-f', 'docker-compose.deploy.yml', 'images', '-q', 'backend', 'frontend'],
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    return out.trim().split(/\r?\n/).filter(Boolean).length >= 2;
  } catch {
    return false;
  }
}

async function startTunnel(frontendPort) {
  const logFd = fs.openSync(LOG_FILE, 'w');
  let child;
  try {
    child = spawn(
      'cloudflared',
      ['tunnel', '--url', `http://127.0.0.1:${frontendPort}`, '--no-autoupdate'],
      { detached: true, windowsHide: true, stdio: ['ignore', logFd, logFd] },
    );
  } finally {
    fs.closeSync(logFd);
  }

  let spawnErr = null;
  child.once('error', (err) => {
    spawnErr = err;
  });
  child.unref();

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (spawnErr) throw spawnErr;
    const content = fs.existsSync(LOG_FILE) ? fs.readFileSync(LOG_FILE, 'utf8') : '';
    const url = extractTunnelUrl(content);
    if (url) return { pid: child.pid, url };
    await sleep(300);
  }

  killPidIfAlive(child.pid);
  throw new Error(`Hết thời gian chờ Cloudflare Quick Tunnel. Xem log: ${LOG_FILE}`);
}

async function cmdStart(forceBuild) {
  if (!isDockerReady()) {
    console.error('Docker Desktop chưa chạy. Hãy mở Docker Desktop rồi chạy lại: npm run demo:start');
    process.exit(1);
  }
  const startedAt = Date.now();
  cleanupState();

  const frontendPort = await findFreePort(3080);
  const backendPort = await findFreePort(frontendPort + 1);
  const postgresPort = await findFreePort(5434);
  const shouldBuild = forceBuild || !hasPrebuiltImages();

  console.log(`Đang mở Cloudflare Quick Tunnel -> http://127.0.0.1:${frontendPort}...`);
  const { pid, url } = await startTunnel(frontendPort);
  fs.writeFileSync(
    STATE_FILE,
    JSON.stringify({ pid, url, frontendPort, backendPort, postgresPort, logFile: LOG_FILE }, null, 2),
  );

  try {
    console.log(
      shouldBuild
        ? 'Đang build & khởi chạy Docker deploy...'
        : 'Đang khởi chạy nhanh Docker deploy từ image có sẵn...',
    );
    const composeArgs = ['compose', '-f', COMPOSE_FILE, 'up', '-d'];
    if (shouldBuild) composeArgs.push('--build');
    composeArgs.push('--wait');

    execFileSync('docker', composeArgs, {
      cwd: ROOT,
      stdio: 'inherit',
      env: {
        ...process.env,
        PUBLIC_URL: url,
        FRONTEND_HOST_PORT: String(frontendPort),
        BACKEND_HOST_PORT: String(backendPort),
        POSTGRES_HOST_PORT: String(postgresPort),
      },
    });

    const userCount = execFileSync(
      'docker',
      ['exec', 'webedu-deploy-postgres', 'psql', '-U', 'postgres', '-d', 'webedu', '-tAc', 'SELECT count(*) FROM users;'],
      { encoding: 'utf8' },
    ).trim();

    if (userCount === '0') {
      const dbPass = process.env.POSTGRES_PASSWORD || 'postgrespassword';
      console.log('DB deploy chưa có dữ liệu, đang seed tài khoản demo...');
      execFileSync('node', ['prisma/seed.mjs'], {
        cwd: path.join(ROOT, 'backend'),
        stdio: 'inherit',
        env: {
          ...process.env,
          DATABASE_URL: `postgresql://postgres:${encodeURIComponent(dbPass)}@127.0.0.1:${postgresPort}/webedu?schema=public`,
          NODE_ENV: 'development',
          ALLOW_TEST_DB_TRUNCATE: 'true',
        },
      });
    }
  } catch (err) {
    cleanupState();
    throw err;
  }

  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log('\n=== WebEdu Demo Sẵn Sàng ===');
  console.log(`URL công khai : ${url}`);
  console.log(`Port nội bộ   : frontend=${frontendPort}, backend=${backendPort}, postgres=${postgresPort}`);
  console.log(`Thời gian bật : ${seconds}s`);
  console.log('Tài khoản mẫu : ' + DEMO_ACCOUNTS.join(', ') + ' (mật khẩu: Password@123)');
  console.log('Tắt demo      : npm run demo:stop');
}

function cmdStop() {
  cleanupState();
  if (!isDockerReady()) {
    console.log('Đã dừng tunnel (Docker Desktop hiện đang tắt).');
    return;
  }
  execFileSync('docker', ['compose', '-f', COMPOSE_FILE, 'down'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  console.log('Đã tắt Cloudflare Tunnel và Docker deploy stack (giữ nguyên volume dữ liệu).');
}

async function runSelfTest() {
  assert.equal(
    extractTunnelUrl('INF | https://api.trycloudflare.com\nINF | https://my-demo-123.trycloudflare.com |'),
    'https://my-demo-123.trycloudflare.com',
  );
  assert.equal(extractTunnelUrl('https://api.trycloudflare.com/v1'), null);
  assert.equal(extractTunnelUrl('no url here'), null);
  const port = await findFreePort(45100);
  assert.ok(Number.isInteger(port) && port >= 45100);
  console.log('self-test OK');
}

const args = process.argv.slice(2);
try {
  if (args.includes('--self-test')) {
    await runSelfTest();
  } else if (args[0] === 'start') {
    await cmdStart(args.includes('--build'));
  } else if (args[0] === 'stop') {
    cmdStop();
  } else {
    console.error('Cách dùng: node scripts/demo-tunnel.mjs <start [--build] | stop | --self-test>');
    process.exit(1);
  }
} catch (err) {
  console.error(err?.message || err);
  process.exit(1);
}
