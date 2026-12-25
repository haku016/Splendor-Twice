import { execSync, spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Runs the real Worker locally with `wrangler dev`, storing Durable Object data on disk so a
 * test can kill the server mid-game and start it again with the same rooms.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STATE_DIR = resolve(ROOT, 'test-results', 'wrangler-state');
const PID_FILE = resolve(ROOT, 'test-results', 'wrangler.pid');

export const SERVER_PORT = 8787;
export const SERVER_URL = `http://127.0.0.1:${SERVER_PORT}`;

async function healthy(): Promise<boolean> {
  try {
    const res = await fetch(`${SERVER_URL}/api/health`);
    return res.ok;
  } catch {
    return false;
  }
}

async function waitFor(check: () => Promise<boolean>, ms: number, what: string): Promise<void> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`timed out waiting for ${what}`);
}

export async function startServer({ fresh = false } = {}): Promise<void> {
  if (fresh) rmSync(STATE_DIR, { recursive: true, force: true });
  mkdirSync(STATE_DIR, { recursive: true });
  // Run wrangler's CLI with node directly (no shell), so the recorded PID is wrangler itself
  // and killing its process tree also stops workerd.
  const cli = resolve(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  const args = [cli, 'dev', '--port', String(SERVER_PORT), '--ip', '127.0.0.1', '--persist-to', STATE_DIR];
  args.push('--var', 'E2E_HOOKS:1', '--show-interactive-dev-session=false');
  const child = spawn(process.execPath, args, {
    cwd: resolve(ROOT, 'apps', 'server'),
    detached: process.platform !== 'win32',
    stdio: 'ignore',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  child.unref();
  writeFileSync(PID_FILE, String(child.pid));
  await waitFor(healthy, 60_000, 'wrangler dev');
}

export async function stopServer(): Promise<void> {
  if (!existsSync(PID_FILE)) return;
  const pid = Number(readFileSync(PID_FILE, 'utf8'));
  rmSync(PID_FILE, { force: true });
  try {
    if (process.platform === 'win32') execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
    else process.kill(-pid, 'SIGTERM');
  } catch {
    // Already gone.
  }
  try {
    await waitFor(async () => !(await healthy()), 10_000, 'server to stop');
  } catch {
    killPortOwner();
    await waitFor(async () => !(await healthy()), 10_000, 'server to stop');
  }
}

/** Fallback: stop whatever still listens on the test port (only ever our own test server). */
function killPortOwner(): void {
  try {
    if (process.platform === 'win32') {
      const out = execSync(`netstat -ano -p tcp`, { encoding: 'utf8' });
      const line = out.split(/\r?\n/).find((l) => l.includes(`127.0.0.1:${SERVER_PORT}`) && /LISTENING/.test(l));
      const owner = line?.trim().split(/\s+/).pop();
      if (owner) execSync(`taskkill /pid ${owner} /T /F`, { stdio: 'ignore' });
    } else {
      execSync(`fuser -k ${SERVER_PORT}/tcp`, { stdio: 'ignore' });
    }
  } catch {
    // Nothing to stop.
  }
}

/** Rearranges the running game in a room (see applyScenario on the server). */
export async function scenario(code: string, name: 'discard' | 'nobles'): Promise<void> {
  const res = await fetch(`${SERVER_URL}/api/test/rooms/${code}/scenario/${name}`, { method: 'POST' });
  if (res.status !== 204) throw new Error(`scenario ${name} failed: ${res.status}`);
}

/*
 * The server must belong to Playwright's main process, which lives for the whole run.
 * Test workers come and go (and take their child processes with them), so a test asks
 * the main process to restart the server through this small local control endpoint.
 */
export const CONTROL_PORT = 8799;

export function startControl(): Server {
  const control = createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/restart') {
      stopServer()
        .then(() => startServer())
        .then(() => res.writeHead(204).end())
        .catch((e: unknown) => res.writeHead(500).end(String(e)));
      return;
    }
    res.writeHead(404).end();
  });
  control.listen(CONTROL_PORT, '127.0.0.1');
  return control;
}

/** Simulates a deploy or crash: the process dies, storage on disk survives. */
export async function restartServer(): Promise<void> {
  const res = await fetch(`http://127.0.0.1:${CONTROL_PORT}/restart`, { method: 'POST' });
  if (res.status !== 204) throw new Error(`restart failed: ${res.status} ${await res.text()}`);
}
