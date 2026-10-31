import net from 'node:net';
import process from 'node:process';
import { spawn } from 'node:child_process';

const CONVEX_PORT = Number(process.env.CONVEX_LOCAL_PORT ?? 3210);
const MAX_CONVEX_RESTARTS = 3;
const HEALTH_INTERVAL_MS = 3_000;
const UNHEALTHY_LIMIT = 3;
const STARTUP_TIMEOUT_MS = 90_000;
const STABLE_RESET_MS = 60_000;

let convexProcess;
let expoProcess;
let shuttingDown = false;
let restartCount = 0;
let unhealthyChecks = 0;
let convexReady = false;
let convexStartedAt = 0;
let convexReadyAt = 0;
let plannedConvexStop = false;

function command(name, args) {
  return spawn(name, args, {
    cwd: process.cwd(),
    stdio: 'inherit',
    detached: process.platform !== 'win32',
    env: process.env,
  });
}

function stopProcess(child) {
  if (!child || child.killed) return;
  try {
    if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGTERM');
    else child.kill('SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  stopProcess(expoProcess);
  stopProcess(convexProcess);
  setTimeout(() => process.exit(code), 150).unref();
}

function portIsOpen() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port: CONVEX_PORT });
    const finish = (open) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(1_000);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function startExpo() {
  if (expoProcess || shuttingDown) return;
  console.log('\nExpo başlatılıyor…');
  expoProcess = command('npx', ['expo', 'start']);
  expoProcess.once('exit', (code, signal) => {
    if (shuttingDown) return;
    console.error(`Expo durdu (${signal ?? code ?? 'bilinmeyen neden'}).`);
    shutdown(code || 1);
  });
}

function startConvex() {
  if (shuttingDown) return;
  console.log(restartCount === 0 ? 'Convex başlatılıyor…' : `Convex yeniden başlatılıyor (${restartCount}/${MAX_CONVEX_RESTARTS})…`);
  convexReady = false;
  convexReadyAt = 0;
  convexStartedAt = Date.now();
  plannedConvexStop = false;
  unhealthyChecks = 0;
  convexProcess = command('npx', ['convex', 'dev']);
  convexProcess.once('exit', (code, signal) => {
    convexProcess = undefined;
    if (shuttingDown) return;
    if (plannedConvexStop) return;
    console.error(`Convex işlemi durdu (${signal ?? code ?? 'bilinmeyen neden'}).`);
    restartConvex();
  });
}

function restartConvex() {
  if (shuttingDown) return;
  if (restartCount >= MAX_CONVEX_RESTARTS) {
    console.error('Convex üç kez yeniden başlatılamadı. Expo kapatılıyor; yukarıdaki hatayı düzeltip npm run dev komutunu yeniden çalıştır.');
    shutdown(1);
    return;
  }
  restartCount += 1;
  plannedConvexStop = true;
  stopProcess(convexProcess);
  convexProcess = undefined;
  setTimeout(startConvex, Math.min(1_000 * restartCount, 3_000));
}

const healthTimer = setInterval(async () => {
  if (shuttingDown) return;
  const open = await portIsOpen();
  if (open) {
    unhealthyChecks = 0;
    if (!convexReady) {
      convexReady = true;
      convexReadyAt = Date.now();
      console.log(`Convex hazır (127.0.0.1:${CONVEX_PORT}).`);
      startExpo();
    }
    if (convexReadyAt && Date.now() - convexReadyAt >= STABLE_RESET_MS) restartCount = 0;
    return;
  }
  if (!convexReady) {
    if (Date.now() - convexStartedAt >= STARTUP_TIMEOUT_MS) {
      console.error('Convex başlangıç süresi aşıldı. Otomatik olarak yeniden başlatılıyor.');
      restartConvex();
    }
    return;
  }
  unhealthyChecks += 1;
  if (unhealthyChecks >= UNHEALTHY_LIMIT) {
    console.error('Convex yerel sunucusu yanıt vermiyor. Otomatik olarak yeniden başlatılıyor.');
    restartConvex();
  }
}, HEALTH_INTERVAL_MS);
healthTimer.unref();

process.once('SIGINT', () => shutdown(0));
process.once('SIGTERM', () => shutdown(0));
process.once('SIGHUP', () => shutdown(0));
process.once('uncaughtException', (error) => {
  console.error(error);
  shutdown(1);
});
process.once('unhandledRejection', (error) => {
  console.error(error);
  shutdown(1);
});

startConvex();
