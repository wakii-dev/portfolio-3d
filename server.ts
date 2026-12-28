import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3000);
const WORKSPACE_ROOT = process.cwd();
const ORCA_DIR = path.resolve(process.env.ORCA_INSTALL_DIR || '/tmp/orca-server');
const ORCA_BIN = path.join(ORCA_DIR, 'bin', 'orca-ide');
const ORCA_VERSION_FILE = path.join(ORCA_DIR, 'VERSION');
const ORCA_DATA_DIR = path.resolve(process.env.ORCA_USER_DATA_PATH || '/tmp/orca-data');
const MAX_LOGS = 400;
const EXPECTED_SHA256 = 'd7fd0b130f3731cd451f0a308643bd5bbc0cc6eb8107d7c18a18f0240bfec140';
const RELEASE_TAG = 'v1.4.324';
const RELEASE_ARCHIVE_URL = `https://github.com/stablyai/orca/releases/download/${RELEASE_TAG}/orca-server-linux-x64.tar.gz`;
const CLOUDFLARED_BIN = path.resolve(process.env.CLOUDFLARED_BIN || '/tmp/cloudflared');
const CLOUDFLARED_URL =
  'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64';
const NGROK_BIN = path.resolve(process.env.NGROK_BIN || '/tmp/ngrok');
const NGROK_URL = 'https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-linux-amd64.tgz';
const DEFAULT_NGROK_DOMAIN = 'alright-squid-hunting.ngrok-free.dev';
const TUNNEL_STATE_FILE = path.resolve(process.env.ORCA_TUNNEL_STATE_FILE || '/tmp/orca-tunnel.json');
const TUNNEL_LOG_FILE = path.resolve(process.env.ORCA_TUNNEL_LOG_FILE || '/tmp/cloudflared.log');
const PORTFOLIO_DIR = path.resolve(process.env.PORTFOLIO_DIR || '/home/appuser/projects/portfolio');
const PORTFOLIO_PERSIST_DIR = path.join(WORKSPACE_ROOT, 'portfolio');
const PORTFOLIO_REPO = 'https://github.com/wakii-dev/portfolio';
const PORTFOLIO_PORT = Number(process.env.PORTFOLIO_PORT || 3001);
const PORTFOLIO_LOG_FILE = path.resolve('/tmp/portfolio-dev.log');

type ServerState = 'stopped' | 'starting' | 'running' | 'stopping' | 'error';
type TunnelState = 'stopped' | 'starting' | 'running' | 'error';
type PairingMode = 'runtime' | 'mobile';

interface LogEntry {
  seq: number;
  ts: string;
  stream: 'stdout' | 'stderr' | 'system';
  message: string;
}

interface OrcaReadyPayload {
  type: 'orca_server_ready';
  schemaVersion: number;
  runtimeId: string;
  endpoint: string;
  boundEndpoint: string;
  advertisedEndpoint: string;
  managedWslCliReconciliation?: string;
  pairing?: {
    available: boolean;
    url?: string;
    endpoint?: string;
    deviceId?: string;
    webClientUrl?: string | null;
    scope?: string;
    reason?: string;
  };
  health?: {
    buildHash?: string;
    buildVersion?: string;
    nodeVersion?: string;
    nodeAbi?: string;
    platform?: string;
    arch?: string;
    pid?: number;
    terminalDaemon?: {
      state?: string;
      ownsFreshSessions?: boolean;
      pid?: number;
      buildVersion?: string;
      entryPath?: string;
      protocolVersion?: number;
      cgroupUnit?: string | null;
      processCeiling?: { state?: string; reason?: string };
      selfTest?: { ok?: boolean; coverage?: string; verdict?: string; durationMs?: number };
    };
    profileStateAuthority?: {
      backend?: string;
      classification?: string;
      authority_mode?: string;
      runtime?: string;
      migrated?: boolean;
    };
    stopRequests?: number;
    fencedManagedStop?: boolean;
    previousUnexpectedExit?: unknown;
  };
}

interface VersionInfo {
  orca: string;
  orcad: string;
  node: string;
  target: string;
  releaseTag: string;
  sha256: string;
}

interface OrcaConfig {
  mode: PairingMode;
  port: number;
  pairingAddress: string;
  allowPublic: boolean;
}

function defaultPairingAddress(): string {
  const override = process.env.ORCA_PAIRING_ADDRESS?.trim();
  if (override) return override;
  const appUrl = process.env.APP_URL?.trim();
  if (!appUrl) return '';
  try {
    const parsed = new URL(appUrl);
    const host = parsed.host.startsWith('ais-dev-')
      ? parsed.host.replace(/^ais-dev-/, 'ais-pre-')
      : parsed.host;
    if (parsed.protocol === 'https:') {
      return `wss://${host}`;
    }
    if (parsed.protocol === 'http:') {
      return `ws://${host}`;
    }
  } catch {
    return '';
  }
  return '';
}

function stripAnsi(input: string): string {
  return input.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '').replace(/\r/g, '');
}

function readVersionInfo(): VersionInfo {
  const fallback: VersionInfo = {
    orca: '1.4.324',
    orcad: 'unknown',
    node: 'unknown',
    target: 'linux-x64-glibc',
    releaseTag: RELEASE_TAG,
    sha256: EXPECTED_SHA256,
  };
  try {
    const raw = fs.readFileSync(ORCA_VERSION_FILE, 'utf8');
    const info = { ...fallback };
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('orca ')) info.orca = trimmed.slice(5).trim();
      else if (trimmed.startsWith('orcad ')) info.orcad = trimmed.slice(6).trim();
      else if (trimmed.startsWith('node ')) info.node = trimmed.slice(5).trim();
      else if (trimmed.startsWith('target ')) info.target = trimmed.slice(7).trim();
    }
    return info;
  } catch {
    return fallback;
  }
}

let installPromise: Promise<{ ok: boolean; error?: string }> | null = null;

function isInstallComplete(): boolean {
  if (!fs.existsSync(ORCA_BIN)) return false;
  if (!fs.existsSync(path.join(ORCA_DIR, 'orcad', 'node_modules'))) return false;
  try {
    fs.accessSync(ORCA_BIN, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function ensureInstallReady(): Promise<{ ok: boolean; error?: string }> {
  fs.mkdirSync(ORCA_DATA_DIR, { recursive: true });
  if (isInstallComplete()) {
    return { ok: true };
  }
  if (installPromise) {
    return installPromise;
  }

  installPromise = (async () => {
    const tmpRoot = path.dirname(ORCA_DIR);
    const archivePath = path.join(tmpRoot, `orca-server-${RELEASE_TAG}.tar.gz`);
    const extractDir = path.join(tmpRoot, `orca-extract-${Date.now()}`);
    try {
      pushLog('system', `Đang tải Orca headless ${RELEASE_TAG} từ GitHub Releases...`);
      fs.mkdirSync(extractDir, { recursive: true });
      await execFileAsync('curl', ['-fsSL', RELEASE_ARCHIVE_URL, '-o', archivePath], { timeout: 120000 });
      const { stdout: hashOut } = await execFileAsync('sha256sum', [archivePath], { timeout: 30000 });
      const actualHash = hashOut.trim().split(/\s+/)[0];
      if (actualHash !== EXPECTED_SHA256) {
        throw new Error(`SHA-256 không khớp (nhận được ${actualHash}).`);
      }
      pushLog('system', `Xác thực SHA-256 thành công (${actualHash.slice(0, 12)}...). Đang giải nén...`);
      await execFileAsync('tar', ['-xzf', archivePath, '-C', extractDir], { timeout: 60000 });
      const entries = fs.readdirSync(extractDir).filter((name) => name.startsWith('orca-server-'));
      if (entries.length === 0) {
        throw new Error('Không tìm thấy thư mục orca-server-* sau khi giải nén.');
      }
      fs.rmSync(ORCA_DIR, { recursive: true, force: true });
      fs.renameSync(path.join(extractDir, entries[0]), ORCA_DIR);
      fs.writeFileSync(path.join(ORCA_DIR, 'package.json'), JSON.stringify({ type: 'commonjs' }, null, 2) + '\n', 'utf8');
      pushLog('system', `Cài đặt hoàn tất tại ${ORCA_DIR}.`);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Tải/cài đặt Orca thất bại.',
      };
    } finally {
      fs.rmSync(archivePath, { force: true });
      fs.rmSync(extractDir, { recursive: true, force: true });
      installPromise = null;
    }
  })();

  return installPromise;
}

function isValidPairingAddress(addr: string): boolean {
  if (addr === '') return true;
  if (addr.length > 256) return false;
  if (addr.startsWith('-')) return false;
  if (/\s/.test(addr)) return false;
  if (/^wss?:\/\/[A-Za-z0-9.\-:\[\]]+(\/[A-Za-z0-9._\-\/]*)?$/.test(addr)) {
    return true;
  }
  if (/^[A-Za-z0-9.\-:\[\]]+$/.test(addr)) {
    return true;
  }
  return false;
}

function isValidPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1024 && port <= 65535 && port !== PORT;
}

let state: ServerState = 'stopped';
let child: ChildProcess | null = null;
let startedAt: number | null = null;
let lastError: string | null = null;
let readyPayload: OrcaReadyPayload | null = null;
let logSeq = 0;
const logs: LogEntry[] = [];
let stdoutBuffer = '';
let stderrBuffer = '';
let config: OrcaConfig = {
  mode: 'runtime',
  port: Number(process.env.ORCA_PORT || 6768),
  pairingAddress: defaultPairingAddress(),
  allowPublic: true,
};
let stoppingPromise: Promise<void> | null = null;
let tunnelState: TunnelState = 'stopped';
let tunnelUrl: string | null = null;
let tunnelError: string | null = null;
let tunnelPid: number | null = null;
let tunnelRegistered = false;
let tunnelStoppingPromise: Promise<void> | null = null;

interface SavedTunnelState {
  pid: number;
  url: string;
  targetPort: number;
  startedAt: number;
  mode: 'quick' | 'named' | 'ngrok';
}

function isCloudflaredPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    const cmdline = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8');
    if (cmdline && !cmdline.includes('cloudflared') && !cmdline.includes('ngrok')) {
      return false;
    }
  } catch {
    // Ignore if /proc/<pid>/cmdline is restricted.
  }
  return true;
}

function readSavedTunnelState(): SavedTunnelState | null {
  try {
    if (!fs.existsSync(TUNNEL_STATE_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(TUNNEL_STATE_FILE, 'utf8')) as Partial<SavedTunnelState>;
    if (
      typeof raw.pid === 'number' &&
      typeof raw.url === 'string' &&
      typeof raw.targetPort === 'number' &&
      isCloudflaredPidAlive(raw.pid)
    ) {
      return {
        pid: raw.pid,
        url: raw.url,
        targetPort: raw.targetPort,
        startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : Date.now(),
        mode: raw.mode === 'named' ? 'named' : raw.mode === 'ngrok' ? 'ngrok' : 'quick',
      };
    }
  } catch {
    // Ignore corrupt state file.
  }
  return null;
}

function syncExternalTunnelState(): SavedTunnelState | null {
  const saved = readSavedTunnelState();
  if (saved) {
    tunnelPid = saved.pid;
    tunnelUrl = saved.url;
    tunnelRegistered = true;
    tunnelState = 'running';
    tunnelError = null;
    return saved;
  }
  if (tunnelPid && !isCloudflaredPidAlive(tunnelPid)) {
    tunnelPid = null;
    tunnelUrl = null;
    tunnelRegistered = false;
    if (tunnelState === 'running') {
      tunnelState = 'stopped';
    }
  }
  return null;
}

async function ensureCloudflaredBinary(): Promise<void> {
  if (fs.existsSync(CLOUDFLARED_BIN)) {
    try {
      fs.accessSync(CLOUDFLARED_BIN, fs.constants.X_OK);
      return;
    } catch {
      fs.chmodSync(CLOUDFLARED_BIN, 0o755);
      return;
    }
  }
  pushLog('system', 'Đang tải cloudflared để mở tunnel công khai ngoài tiến trình Orca...');
  await execFileAsync('curl', ['-fsSL', CLOUDFLARED_URL, '-o', CLOUDFLARED_BIN], { timeout: 60000 });
  fs.chmodSync(CLOUDFLARED_BIN, 0o755);
  pushLog('system', `Đã cài cloudflared tại ${CLOUDFLARED_BIN}.`);
}

async function killPidSafely(pid: number): Promise<void> {
  if (!isCloudflaredPidAlive(pid)) return;
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    return;
  }
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 150));
    if (!isCloudflaredPidAlive(pid)) return;
  }
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // Already exited.
  }
}

async function stopTunnel(): Promise<void> {
  if (tunnelStoppingPromise) return tunnelStoppingPromise;
  tunnelStoppingPromise = (async () => {
    const saved = readSavedTunnelState();
    const pids = new Set<number>();
    if (saved?.pid) pids.add(saved.pid);
    if (tunnelPid) pids.add(tunnelPid);
    for (const pid of pids) {
      await killPidSafely(pid);
    }
    fs.rmSync(TUNNEL_STATE_FILE, { force: true });
    tunnelPid = null;
    tunnelUrl = null;
    tunnelRegistered = false;
    tunnelState = 'stopped';
    tunnelStoppingPromise = null;
  })();
  return tunnelStoppingPromise;
}

async function ensureNgrokBinary(): Promise<void> {
  if (fs.existsSync(NGROK_BIN)) {
    try {
      fs.accessSync(NGROK_BIN, fs.constants.X_OK);
      return;
    } catch {
      fs.chmodSync(NGROK_BIN, 0o755);
      return;
    }
  }
  pushLog('system', 'Đang tải ngrok để mở tunnel tĩnh cho Orca...');
  const tgzPath = '/tmp/ngrok-v3.tgz';
  await execFileAsync('curl', ['-fsSL', NGROK_URL, '-o', tgzPath], { timeout: 60000 });
  await execFileAsync('tar', ['-xzf', tgzPath, '-C', path.dirname(NGROK_BIN)], { timeout: 30000 });
  fs.rmSync(tgzPath, { force: true });
  fs.chmodSync(NGROK_BIN, 0o755);
  pushLog('system', `Đã cài ngrok tại ${NGROK_BIN}.`);
}

async function fetchNgrokPublicUrl(): Promise<string | null> {
  try {
    const resp = await fetch('http://127.0.0.1:4040/api/tunnels', { signal: AbortSignal.timeout(1500) });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { tunnels?: Array<{ public_url?: string }> };
    const httpsTunnel = data.tunnels?.find((t) => typeof t.public_url === 'string' && t.public_url.startsWith('https://'));
    return httpsTunnel?.public_url || null;
  } catch {
    return null;
  }
}

async function startNgrokTunnel(targetPort: number, authToken: string, domain: string): Promise<string> {
  try {
    await ensureNgrokBinary();
  } catch (err) {
    tunnelState = 'error';
    tunnelError = err instanceof Error ? err.message : 'Không tải được ngrok.';
    pushLog('system', `ngrok lỗi: ${tunnelError}`);
    throw new Error(tunnelError);
  }

  const cleanDomain = domain
    .replace(/^https?:\/\//i, '')
    .replace(/^wss?:\/\//i, '')
    .replace(/\/+$/, '');
  const args = ['http'];
  if (cleanDomain) {
    args.push(`--url=${cleanDomain}`);
  }
  args.push(String(targetPort), '--log=stdout', '--log-format=json');

  const ngrokEnv: NodeJS.ProcessEnv = { ...process.env, NGROK_AUTHTOKEN: authToken };
  delete ngrokEnv.HTTP_PROXY;
  delete ngrokEnv.HTTPS_PROXY;
  delete ngrokEnv.http_proxy;
  delete ngrokEnv.https_proxy;
  delete ngrokEnv.ALL_PROXY;
  delete ngrokEnv.all_proxy;

  const logFd = fs.openSync(TUNNEL_LOG_FILE, 'w');
  const proc = spawn(NGROK_BIN, args, {
    detached: true,
    stdio: ['ignore', logFd, logFd],
    env: ngrokEnv,
  });
  fs.closeSync(logFd);

  if (!proc.pid) {
    tunnelState = 'error';
    tunnelError = 'Không khởi chạy được tiến trình ngrok.';
    throw new Error(tunnelError);
  }

  const spawnedPid = proc.pid;
  tunnelPid = spawnedPid;
  proc.unref();

  if (cleanDomain) {
    tunnelUrl = `wss://${cleanDomain}`;
    pushLog('system', `ngrok static tunnel (PID ${spawnedPid}): ${tunnelUrl}`);
  }

  const deadline = Date.now() + 24000;
  while (Date.now() < deadline) {
    if (!isCloudflaredPidAlive(spawnedPid)) {
      let detail = '';
      try {
        const lines = fs
          .readFileSync(TUNNEL_LOG_FILE, 'utf8')
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        const errLine = [...lines]
          .reverse()
          .find((l) => l.includes('"lvl":"eror"') || l.includes('"lvl":"crit"') || l.startsWith('ERROR:'));
        detail = errLine || lines[lines.length - 1] || '';
      } catch {
        detail = '';
      }
      tunnelPid = null;
      tunnelState = 'error';
      tunnelError = detail
        ? `ngrok thoát sớm: ${detail.slice(0, 260)}`
        : 'ngrok thoát sớm khi khởi tạo tunnel.';
      pushLog('system', tunnelError);
      throw new Error(tunnelError);
    }

    const publicUrl = await fetchNgrokPublicUrl();
    if (publicUrl) {
      const host = publicUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
      tunnelUrl = `wss://${host}`;
      tunnelRegistered = true;
      tunnelState = 'running';
      const stateRecord: SavedTunnelState = {
        pid: spawnedPid,
        url: tunnelUrl,
        targetPort,
        startedAt: Date.now(),
        mode: 'ngrok',
      };
      fs.writeFileSync(TUNNEL_STATE_FILE, JSON.stringify(stateRecord, null, 2) + '\n', 'utf8');
      pushLog('system', `ngrok Tunnel đã kết nối: ${tunnelUrl}`);
      return tunnelUrl;
    }

    await new Promise((r) => setTimeout(r, 400));
  }

  await killPidSafely(spawnedPid);
  tunnelPid = null;
  tunnelState = 'error';
  tunnelError = 'Hết thời gian chờ ngrok cấp URL.';
  pushLog('system', tunnelError);
  throw new Error(tunnelError);
}

async function startTunnel(targetPort: number, forceNew = false): Promise<string> {
  const ngrokToken = process.env.NGROK_AUTHTOKEN?.trim() || '';
  const ngrokDomain = process.env.NGROK_DOMAIN?.trim() || DEFAULT_NGROK_DOMAIN;
  const token = process.env.CLOUDFLARE_TUNNEL_TOKEN?.trim() || '';
  const hostname = process.env.CLOUDFLARE_TUNNEL_HOSTNAME?.trim() || '';
  const expectedMode: 'quick' | 'named' | 'ngrok' = ngrokToken
    ? 'ngrok'
    : token && hostname
      ? 'named'
      : 'quick';

  if (!forceNew) {
    const existing = syncExternalTunnelState();
    if (existing && existing.targetPort === targetPort && existing.mode === expectedMode) {
      pushLog('system', `Tái sử dụng tunnel ngoài Orca (${existing.mode}, PID ${existing.pid}): ${existing.url}`);
      return existing.url;
    }
  }

  await stopTunnel();
  tunnelState = 'starting';
  tunnelUrl = null;
  tunnelError = null;
  tunnelRegistered = false;
  tunnelPid = null;

  if (expectedMode === 'ngrok') {
    return startNgrokTunnel(targetPort, ngrokToken, ngrokDomain);
  }

  try {
    await ensureCloudflaredBinary();
  } catch (err) {
    tunnelState = 'error';
    tunnelError = err instanceof Error ? err.message : 'Không tải được cloudflared.';
    pushLog('system', `Tunnel lỗi: ${tunnelError}`);
    throw new Error(tunnelError);
  }

  const logFd = fs.openSync(TUNNEL_LOG_FILE, 'w');
  const args =
    expectedMode === 'named'
      ? ['tunnel', '--no-autoupdate', '--protocol', 'http2', 'run']
      : ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', `http://127.0.0.1:${targetPort}`];

  const proc = spawn(CLOUDFLARED_BIN, args, {
    detached: true,
    stdio: ['ignore', logFd, logFd],
    env: expectedMode === 'named' ? { ...process.env, TUNNEL_TOKEN: token } : process.env,
  });
  fs.closeSync(logFd);

  if (!proc.pid) {
    tunnelState = 'error';
    tunnelError = 'Không khởi chạy được tiến trình cloudflared độc lập.';
    throw new Error(tunnelError);
  }

  const spawnedPid = proc.pid;
  tunnelPid = spawnedPid;
  proc.unref();

  let namedUrl: string | null = null;
  if (expectedMode === 'named') {
    const cleanHost = hostname.replace(/^https?:\/\//i, '').replace(/^wss?:\/\//i, '').replace(/\/+$/, '');
    namedUrl = `wss://${cleanHost}`;
    tunnelUrl = namedUrl;
    pushLog('system', `Cloudflare Named Tunnel (PID ${spawnedPid}): ${namedUrl}`);
  }

  const deadline = Date.now() + 24000;
  while (Date.now() < deadline) {
    if (!isCloudflaredPidAlive(spawnedPid)) {
      tunnelPid = null;
      tunnelState = 'error';
      tunnelError = 'cloudflared thoát sớm khi khởi tạo tunnel.';
      throw new Error(tunnelError);
    }

    let logText = '';
    try {
      logText = fs.readFileSync(TUNNEL_LOG_FILE, 'utf8');
    } catch {
      logText = '';
    }

    if (expectedMode === 'quick' && !tunnelUrl) {
      const match = logText.match(/https:\/\/([a-z0-9-]+\.trycloudflare\.com)/i);
      if (match) {
        tunnelUrl = `wss://${match[1]}`;
        pushLog('system', `Cloudflare Tunnel ngoài Orca (PID ${spawnedPid}): ${tunnelUrl}`);
      }
    }

    if (logText.includes('Registered tunnel connection') && tunnelUrl) {
      tunnelRegistered = true;
      tunnelState = 'running';
      const stateRecord: SavedTunnelState = {
        pid: spawnedPid,
        url: tunnelUrl,
        targetPort,
        startedAt: Date.now(),
        mode: expectedMode,
      };
      fs.writeFileSync(TUNNEL_STATE_FILE, JSON.stringify(stateRecord, null, 2) + '\n', 'utf8');
      pushLog('system', 'Cloudflare Tunnel độc lập đã kết nối tới Cloudflare edge.');
      return tunnelUrl;
    }

    await new Promise((r) => setTimeout(r, 300));
  }

  if (tunnelUrl) {
    tunnelState = 'running';
    const stateRecord: SavedTunnelState = {
      pid: spawnedPid,
      url: tunnelUrl,
      targetPort,
      startedAt: Date.now(),
      mode: expectedMode,
    };
    fs.writeFileSync(TUNNEL_STATE_FILE, JSON.stringify(stateRecord, null, 2) + '\n', 'utf8');
    return tunnelUrl;
  }

  await killPidSafely(spawnedPid);
  tunnelPid = null;
  tunnelState = 'error';
  tunnelError = 'Hết thời gian chờ Cloudflare Tunnel cấp URL.';
  pushLog('system', tunnelError);
  throw new Error(tunnelError);
}

function pushLog(stream: LogEntry['stream'], raw: string) {
  const cleaned = stripAnsi(raw).trim();
  if (!cleaned) return;
  const entry: LogEntry = {
    seq: ++logSeq,
    ts: new Date().toISOString(),
    stream,
    message: cleaned,
  };
  logs.push(entry);
  if (logs.length > MAX_LOGS) {
    logs.splice(0, logs.length - MAX_LOGS);
  }
}

function handleStreamChunk(stream: 'stdout' | 'stderr', chunk: Buffer) {
  const text = chunk.toString('utf8');
  if (stream === 'stdout') {
    stdoutBuffer += text;
    const lines = stdoutBuffer.split('\n');
    stdoutBuffer = lines.pop() ?? '';
    for (const line of lines) {
      processLine('stdout', line);
    }
  } else {
    stderrBuffer += text;
    const lines = stderrBuffer.split('\n');
    stderrBuffer = lines.pop() ?? '';
    for (const line of lines) {
      processLine('stderr', line);
    }
  }
}

function processLine(stream: 'stdout' | 'stderr', rawLine: string) {
  const trimmed = rawLine.trim();
  if (!trimmed) return;

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as OrcaReadyPayload & { ok?: boolean; error?: { message?: string } };
      if (parsed.type === 'orca_server_ready') {
        const sanitized: OrcaReadyPayload = {
          ...parsed,
          pairing: parsed.pairing
            ? {
                available: parsed.pairing.available,
                url: parsed.pairing.url,
                endpoint: parsed.pairing.endpoint,
                deviceId: parsed.pairing.deviceId,
                webClientUrl: parsed.pairing.webClientUrl,
                scope: parsed.pairing.scope,
                reason: parsed.pairing.reason,
              }
            : undefined,
        };
        readyPayload = sanitized;
        state = 'running';
        startedAt = Date.now();
        lastError = null;
        pushLog(
          'system',
          `orca_server_ready: runtimeId=${parsed.runtimeId} bound=${parsed.boundEndpoint} advertised=${parsed.advertisedEndpoint} scope=${parsed.pairing?.scope ?? 'none'}`
        );
        void ensurePortfolioRegisteredInOrca();
        return;
      }
      if (parsed.ok === false && parsed.error?.message) {
        lastError = parsed.error.message;
        pushLog(stream, parsed.error.message);
        return;
      }
    } catch {
      // Not JSON; fall through to normal logging.
    }
  }

  pushLog(stream, rawLine);
}

let registeringPortfolio = false;
async function ensurePortfolioRegisteredInOrca(): Promise<void> {
  if (registeringPortfolio) return;
  registeringPortfolio = true;
  try {
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline && !fs.existsSync(PORTFOLIO_DIR)) {
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (!fs.existsSync(PORTFOLIO_DIR) || !fs.existsSync(ORCA_BIN)) return;

    const orcaEnv: NodeJS.ProcessEnv = { ...process.env, ORCA_USER_DATA_PATH: ORCA_DATA_DIR };
    const { stdout: listOut } = await execFileAsync(ORCA_BIN, ['repo', 'list', '--json'], {
      env: orcaEnv,
      timeout: 15000,
    });
    const listData = JSON.parse(listOut) as { result?: { repos?: Array<{ path?: string }> } };
    const alreadyExists = listData.result?.repos?.some(
      (r) => typeof r.path === 'string' && path.resolve(r.path) === path.resolve(PORTFOLIO_DIR)
    );
    if (alreadyExists) return;

    const kind = fs.existsSync(path.join(PORTFOLIO_DIR, '.git')) ? 'git' : 'folder';
    await execFileAsync(ORCA_BIN, ['repo', 'add', '--path', PORTFOLIO_DIR, '--kind', kind, '--json'], {
      env: orcaEnv,
      timeout: 15000,
    });
    pushLog('system', `Đã tự động thêm project portfolio (${PORTFOLIO_DIR}, kind=${kind}) vào Orca server.`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    pushLog('system', `Không thể tự thêm project vào Orca: ${msg}`);
  } finally {
    registeringPortfolio = false;
  }
}

async function stopOrca(): Promise<void> {
  if (stoppingPromise) return stoppingPromise;
  if (!child) {
    state = 'stopped';
    readyPayload = null;
    startedAt = null;
    return;
  }

  state = 'stopping';
  pushLog('system', 'Đang dừng tiến trình orca-ide serve...');
  const proc = child;

  stoppingPromise = new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      child = null;
      readyPayload = null;
      startedAt = null;
      state = 'stopped';
      stoppingPromise = null;
      resolve();
    };

    proc.once('exit', finish);
    try {
      proc.kill('SIGTERM');
    } catch {
      finish();
      return;
    }

    setTimeout(() => {
      if (!settled) {
        try {
          proc.kill('SIGKILL');
        } catch {
          // Process already exited.
        }
        finish();
      }
    }, 5000);
  });

  return stoppingPromise;
}

async function startOrca(nextConfig?: Partial<OrcaConfig>): Promise<void> {
  state = 'starting';
  lastError = null;
  const check = await ensureInstallReady();
  if (!check.ok) {
    state = 'error';
    lastError = check.error ?? 'Thiếu bản cài đặt Orca.';
    pushLog('system', lastError);
    throw new Error(lastError);
  }

  if (nextConfig) {
    const mode = nextConfig.mode ?? config.mode;
    if (mode !== 'runtime' && mode !== 'mobile') {
      throw new Error('Chế độ ghép nối không hợp lệ.');
    }
    const port = nextConfig.port !== undefined ? Number(nextConfig.port) : config.port;
    if (!isValidPort(port)) {
      throw new Error(`Cổng phải từ 1024 đến 65535 và khác ${PORT}.`);
    }
    const pairingAddress =
      nextConfig.pairingAddress !== undefined ? nextConfig.pairingAddress.trim() : config.pairingAddress;
    if (!isValidPairingAddress(pairingAddress)) {
      throw new Error('Địa chỉ pairing không hợp lệ.');
    }
    config = {
      mode,
      port,
      pairingAddress,
      allowPublic: nextConfig.allowPublic ?? config.allowPublic,
    };
  }

  if (child) {
    await stopOrca();
  }

  const bindAddr = config.mode === 'mobile' ? '0.0.0.0' : '127.0.0.1';
  const args = ['serve', '--port', String(config.port), '--bind', bindAddr];
  if (config.pairingAddress) {
    args.push('--pairing-address', config.pairingAddress);
  }
  if (config.allowPublic) {
    args.push('--allow-public');
  }
  if (config.mode === 'mobile') {
    args.push('--mobile-pairing');
  }
  args.push('--json');

  stdoutBuffer = '';
  stderrBuffer = '';
  readyPayload = null;
  lastError = null;
  state = 'starting';
  pushLog('system', `Khởi chạy: orca-ide ${args.join(' ')}`);

  const proc = spawn(ORCA_BIN, args, {
    cwd: WORKSPACE_ROOT,
    env: {
      ...process.env,
      ORCA_USER_DATA_PATH: ORCA_DATA_DIR,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child = proc;
  proc.stdout?.on('data', (chunk: Buffer) => handleStreamChunk('stdout', chunk));
  proc.stderr?.on('data', (chunk: Buffer) => handleStreamChunk('stderr', chunk));

  proc.on('error', (err) => {
    lastError = err.message;
    state = 'error';
    pushLog('system', `Lỗi tiến trình: ${err.message}`);
    child = null;
    readyPayload = null;
    startedAt = null;
  });

  proc.on('exit', (code, signal) => {
    if (child !== proc) return;
    child = null;
    readyPayload = null;
    startedAt = null;
    if (state === 'stopping') {
      state = 'stopped';
      pushLog('system', `Đã dừng orca-ide (signal=${signal ?? 'none'}).`);
    } else if (code !== 0 && code !== null) {
      state = 'error';
      if (!lastError) {
        lastError = `orca-ide thoát với mã ${code}.`;
      }
      pushLog('system', `Tiến trình thoát bất ngờ (code=${code}, signal=${signal ?? 'none'}).`);
    } else {
      state = 'stopped';
      pushLog('system', 'orca-ide đã thoát.');
    }
  });
}

const CLI_ALLOWLIST: Record<string, { args: string[]; label: string; mutating?: boolean }> = {
  status: { args: ['status', '--json'], label: 'orca-ide status --json' },
  'environment-list': { args: ['environment', 'list', '--json'], label: 'orca-ide environment list --json' },
  'host-list': { args: ['host', 'list', '--json'], label: 'orca-ide host list --json' },
  'skills-list': { args: ['skills', 'list', '--json'], label: 'orca-ide skills list --json' },
  'skills-installed': { args: ['skills', 'installed', '--json'], label: 'orca-ide skills installed --json' },
  'mcp-list': { args: ['mcp', 'list', '--json'], label: 'orca-ide mcp list --json' },
  'account-list': { args: ['account', 'list', '--json'], label: 'orca-ide account list --json' },
  'pair-runtime': { args: ['pair', '--json'], label: 'orca-ide pair --json', mutating: true },
  'pair-mobile': { args: ['pair', '--mobile', '--json'], label: 'orca-ide pair --mobile --json', mutating: true },
};

function getStatusSnapshot() {
  syncExternalTunnelState();
  const installed = fs.existsSync(ORCA_BIN);
  return {
    installed,
    installPath: ORCA_DIR,
    dataPath: ORCA_DATA_DIR,
    version: readVersionInfo(),
    state,
    pid: child?.pid ?? null,
    startedAt,
    uptimeSec: startedAt && state === 'running' ? Math.floor((Date.now() - startedAt) / 1000) : 0,
    lastError,
    config,
    appUrl: process.env.APP_URL || '',
    defaultPairingAddress: defaultPairingAddress(),
    ready: readyPayload,
    tunnel: {
      state: tunnelState,
      url: tunnelUrl,
      registered: tunnelRegistered,
      error: tunnelError,
      pid: tunnelPid,
      external: true,
    },
    logCount: logs.length,
    latestSeq: logSeq,
  };
}

function isPortListening(port: number, host = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(port, host);
    socket.setTimeout(800);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function ensureClaudeClientInstalled(): Promise<void> {
  try {
    const npmGlobalBin = '/home/appuser/.npm-global/bin';
    const claudeBin = path.join(npmGlobalBin, 'claude');
    if (!fs.existsSync(claudeBin)) {
      pushLog('system', 'Đang tự động cài đặt Claude Code sau khi reset...');
      await execFileAsync('npm', ['config', 'set', 'prefix', '/home/appuser/.npm-global'], { timeout: 15000 });
      await execFileAsync('npm', ['install', '-g', '@anthropic-ai/claude-code'], { timeout: 60000 });
      pushLog('system', 'Claude Code đã được cài đặt thành công.');
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    pushLog('system', `Không thể tự cài Claude Code: ${msg}`);
  }
}

let portfolioPromise: Promise<void> | null = null;

async function ensurePortfolioRunning(): Promise<void> {
  if (portfolioPromise) return portfolioPromise;
  portfolioPromise = (async () => {
    try {
      void ensureClaudeClientInstalled();

      if (await isPortListening(PORTFOLIO_PORT)) {
        return;
      }

      if (!fs.existsSync(path.join(PORTFOLIO_DIR, 'package.json'))) {
        fs.mkdirSync(path.dirname(PORTFOLIO_DIR), { recursive: true });
        pushLog('system', `Đang clone ${PORTFOLIO_REPO} về ${PORTFOLIO_DIR}...`);
        await execFileAsync('git', ['clone', PORTFOLIO_REPO, PORTFOLIO_DIR], { timeout: 120000 });
      }

      // Auto-restore persisted 3D portfolio UI from /app/applet/portfolio after container resets
      let needsInstall = !fs.existsSync(path.join(PORTFOLIO_DIR, 'node_modules'));
      if (fs.existsSync(path.join(PORTFOLIO_PERSIST_DIR, 'src', 'components', 'PortfolioExperience.tsx'))) {
        const markerPath = path.join(PORTFOLIO_DIR, 'src', 'components', 'PortfolioExperience.tsx');
        const pkgPath = path.join(PORTFOLIO_DIR, 'package.json');
        const hasThreeDep = fs.existsSync(pkgPath) && fs.readFileSync(pkgPath, 'utf8').includes('"three"');
        if (!fs.existsSync(markerPath) || !hasThreeDep) {
          pushLog('system', `Đang khôi phục giao diện 3D từ ${PORTFOLIO_PERSIST_DIR}...`);
          fs.cpSync(PORTFOLIO_PERSIST_DIR, PORTFOLIO_DIR, { recursive: true, force: true });
          const giPath = path.join(PORTFOLIO_DIR, '.gitignore');
          if (fs.existsSync(giPath)) {
            const giText = fs.readFileSync(giPath, 'utf8');
            if (!giText.includes('.data/')) {
              fs.writeFileSync(giPath, `${giText.trimEnd()}\n\n# local contact submissions\n.data/\n`, 'utf8');
            }
          }
          needsInstall = true;
        }
      }

      if (needsInstall) {
        pushLog('system', 'Đang cài dependencies cho portfolio (bun install)...');
        await execFileAsync('bun', ['install', '--cwd', PORTFOLIO_DIR], { timeout: 180000 });
      }

      if (fs.existsSync(ORCA_BIN)) {
        try {
          await execFileAsync(ORCA_BIN, ['repo', 'add', '--path', PORTFOLIO_DIR, '--kind', 'git', '--json'], {
            cwd: WORKSPACE_ROOT,
            timeout: 10000,
            env: { ...process.env, ORCA_USER_DATA_PATH: ORCA_DATA_DIR },
          });
        } catch {
          // Repo may already be registered.
        }
      }

      const cmd = `npx next dev --port ${PORTFOLIO_PORT} --hostname 0.0.0.0`;
      let startedViaOrca = false;
      if (state === 'running' && fs.existsSync(ORCA_BIN)) {
        try {
          await execFileAsync(
            ORCA_BIN,
            [
              'terminal',
              'create',
              '--worktree',
              `path:${PORTFOLIO_DIR}`,
              '--title',
              'dev',
              '--command',
              cmd,
              '--keep-open',
              '--json',
            ],
            {
              cwd: WORKSPACE_ROOT,
              timeout: 12000,
              env: { ...process.env, ORCA_USER_DATA_PATH: ORCA_DATA_DIR },
            }
          );
          startedViaOrca = true;
          pushLog('system', `Đã chạy portfolio dev trong terminal Orca (port ${PORTFOLIO_PORT}).`);
        } catch {
          startedViaOrca = false;
        }
      }

      if (!startedViaOrca) {
        const logFd = fs.openSync(PORTFOLIO_LOG_FILE, 'w');
        const proc = spawn('npx', ['next', 'dev', '--port', String(PORTFOLIO_PORT), '--hostname', '0.0.0.0'], {
          cwd: PORTFOLIO_DIR,
          detached: true,
          stdio: ['ignore', logFd, logFd],
        });
        fs.closeSync(logFd);
        proc.unref();
        pushLog('system', `Đã khởi chạy portfolio dev ở nền (port ${PORTFOLIO_PORT}).`);
      }

      for (let i = 0; i < 30; i++) {
        if (await isPortListening(PORTFOLIO_PORT)) break;
        await new Promise((r) => setTimeout(r, 400));
      }
    } finally {
      portfolioPromise = null;
    }
  })();
  return portfolioPromise;
}

function proxyHttpToPortfolio(req: express.Request, res: express.Response) {
  const upstreamReq = http.request(
    {
      hostname: '127.0.0.1',
      port: PORTFOLIO_PORT,
      path: req.originalUrl || req.url,
      method: req.method,
      headers: {
        ...req.headers,
        host: `127.0.0.1:${PORTFOLIO_PORT}`,
      },
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode || 200, upstreamRes.headers);
      upstreamRes.pipe(res);
    }
  );

  upstreamReq.on('error', () => {
    if (res.headersSent) {
      res.end();
      return;
    }
    const reqPath = (req.originalUrl || req.url || '/').split('?')[0];
    const isHtmlNav =
      (req.method === 'GET' || req.method === 'HEAD') &&
      !reqPath.startsWith('/_next/') &&
      !reqPath.startsWith('/api/');
    if (isHtmlNav) {
      res
        .status(200)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .setHeader('Cache-Control', 'no-store')
        .send(
          '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="2"><title>Đang khởi động Portfolio…</title></head><body style="background:#09090b;color:#e4e4e7;font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;"><p>Đang khởi động Next.js Portfolio…</p></body></html>'
        );
      return;
    }
    res.status(503).setHeader('Content-Type', 'application/json; charset=utf-8').end(
      JSON.stringify({ error: 'Portfolio dev server is still starting' })
    );
  });

  req.pipe(upstreamReq);
}

async function bootstrap() {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api/orca', express.json({ limit: '64kb' }));

  app.get('/api/orca/status', (_req, res) => {
    res.json(getStatusSnapshot());
  });

  app.get('/api/orca/logs', (req, res) => {
    const afterParam = Number(req.query.after || 0);
    const after = Number.isFinite(afterParam) && afterParam > 0 ? afterParam : 0;
    const filtered = after > 0 ? logs.filter((entry) => entry.seq > after) : logs;
    res.json({
      latestSeq: logSeq,
      entries: filtered,
    });
  });

  app.delete('/api/orca/logs', (_req, res) => {
    logs.length = 0;
    res.json({ ok: true, latestSeq: logSeq });
  });

  app.post('/api/orca/start', async (req, res) => {
    try {
      const body = (req.body || {}) as Partial<OrcaConfig>;
      await startOrca(body);
      res.json({ ok: true, status: getStatusSnapshot() });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Không thể khởi động Orca.' });
    }
  });

  app.post('/api/orca/stop', async (_req, res) => {
    await stopOrca();
    res.json({ ok: true, status: getStatusSnapshot() });
  });

  app.post('/api/orca/restart', async (req, res) => {
    try {
      const body = (req.body || {}) as Partial<OrcaConfig>;
      await startOrca(body);
      res.json({ ok: true, status: getStatusSnapshot() });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Không thể khởi động lại Orca.' });
    }
  });

  app.post('/api/orca/tunnel/start', async (req, res) => {
    try {
      const rotate = Boolean(req.body?.rotate);
      const wssUrl = await startTunnel(config.port, rotate);
      if (state === 'running' || state === 'starting') {
        await startOrca({ pairingAddress: wssUrl });
      } else {
        config = { ...config, pairingAddress: wssUrl };
      }
      res.json({ ok: true, status: getStatusSnapshot() });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Không mở được tunnel.' });
    }
  });

  app.post('/api/orca/tunnel/stop', async (_req, res) => {
    await stopTunnel();
    res.json({ ok: true, status: getStatusSnapshot() });
  });

  app.post('/api/orca/cli', async (req, res) => {
    const commandId = typeof req.body?.command === 'string' ? req.body.command : '';
    const spec = CLI_ALLOWLIST[commandId];
    if (!spec) {
      res.status(400).json({ ok: false, error: 'Lệnh CLI không nằm trong danh sách cho phép.' });
      return;
    }

    const args = [...spec.args];
    if ((commandId === 'pair-runtime' || commandId === 'pair-mobile') && config.pairingAddress) {
      args.push('--address', config.pairingAddress, '--rotate');
    } else if (commandId === 'pair-runtime' || commandId === 'pair-mobile') {
      args.push('--rotate');
    }

    const started = Date.now();
    try {
      const { stdout, stderr } = await execFileAsync(ORCA_BIN, args, {
        cwd: WORKSPACE_ROOT,
        timeout: 12000,
        maxBuffer: 1024 * 1024,
        env: {
          ...process.env,
          ORCA_USER_DATA_PATH: ORCA_DATA_DIR,
        },
      });
      const cleanedOut = stripAnsi(stdout).trim();
      const cleanedErr = stripAnsi(stderr).trim();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(cleanedOut);
      } catch {
        parsed = null;
      }

      if (spec.mutating && parsed && typeof parsed === 'object') {
        const p = parsed as { pairingUrl?: string; url?: string; deviceId?: string; endpoint?: string; scope?: string };
        const nextUrl = p.pairingUrl || p.url;
        if (nextUrl && readyPayload) {
          readyPayload = {
            ...readyPayload,
            pairing: {
              available: true,
              url: nextUrl,
              endpoint: p.endpoint || readyPayload.pairing?.endpoint,
              deviceId: p.deviceId || readyPayload.pairing?.deviceId,
              scope: p.scope || (commandId === 'pair-mobile' ? 'mobile' : 'runtime'),
              webClientUrl: null,
            },
          };
        }
      }

      res.json({
        ok: true,
        command: spec.label,
        durationMs: Date.now() - started,
        stdout: cleanedOut,
        stderr: cleanedErr,
        parsed,
      });
    } catch (err) {
      const execErr = err as { stdout?: string; stderr?: string; message?: string; code?: number | string };
      res.status(500).json({
        ok: false,
        command: spec.label,
        durationMs: Date.now() - started,
        stdout: stripAnsi(String(execErr.stdout || '')).trim(),
        stderr: stripAnsi(String(execErr.stderr || '')).trim(),
        error: execErr.message || 'Thực thi lệnh thất bại.',
        exitCode: execErr.code ?? null,
      });
    }
  });

  const isValidEnvName = (name: string) => /^[A-Za-z0-9._-]{1,64}$/.test(name);
  const isValidPairingCode = (code: string) =>
    /^orca:\/\/pair\?code=[A-Za-z0-9_=-]+$/.test(code) && code.length <= 2048;

  app.get('/api/orca/environments', async (_req, res) => {
    try {
      const check = await ensureInstallReady();
      if (!check.ok) {
        res.status(500).json({ ok: false, error: check.error || 'Chưa cài đặt Orca.' });
        return;
      }
      const { stdout } = await execFileAsync(ORCA_BIN, ['environment', 'list', '--json'], {
        cwd: WORKSPACE_ROOT,
        timeout: 10000,
        env: { ...process.env, ORCA_USER_DATA_PATH: ORCA_DATA_DIR },
      });
      const parsed = JSON.parse(stripAnsi(stdout).trim()) as {
        ok?: boolean;
        result?: { environments?: unknown[] };
      };
      res.json({ ok: true, environments: parsed.result?.environments ?? [] });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Không lấy được danh sách server từ xa.',
      });
    }
  });

  app.post('/api/orca/environments/add', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const pairingCode = typeof req.body?.pairingCode === 'string' ? req.body.pairingCode.trim() : '';
    if (!isValidEnvName(name)) {
      res.status(400).json({
        ok: false,
        error: 'Tên server chỉ được chứa chữ cái, số, dấu chấm, gạch dưới hoặc gạch ngang (tối đa 64 ký tự).',
      });
      return;
    }
    if (!isValidPairingCode(pairingCode)) {
      res.status(400).json({
        ok: false,
        error: 'Mã pairing phải có dạng orca://pair?code=...',
      });
      return;
    }
    try {
      const check = await ensureInstallReady();
      if (!check.ok) {
        res.status(500).json({ ok: false, error: check.error || 'Chưa cài đặt Orca.' });
        return;
      }
      const { stdout, stderr } = await execFileAsync(
        ORCA_BIN,
        ['environment', 'add', '--name', name, '--pairing-code', pairingCode, '--json'],
        {
          cwd: WORKSPACE_ROOT,
          timeout: 15000,
          env: { ...process.env, ORCA_USER_DATA_PATH: ORCA_DATA_DIR },
        }
      );
      const out = stripAnsi(stdout).trim();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(out);
      } catch {
        parsed = null;
      }
      pushLog('system', `Đã kết nối server Orca từ xa "${name}".`);
      res.json({ ok: true, result: parsed, stdout: out, stderr: stripAnsi(stderr).trim() });
    } catch (err) {
      const execErr = err as { stdout?: string; stderr?: string; message?: string };
      const rawOut = stripAnsi(String(execErr.stdout || '')).trim();
      let parsedErr: string | null = null;
      try {
        const parsed = JSON.parse(rawOut) as { error?: { message?: string } };
        parsedErr = parsed?.error?.message ?? null;
      } catch {
        parsedErr = null;
      }
      res.status(400).json({
        ok: false,
        error: parsedErr || stripAnsi(String(execErr.stderr || '')).trim() || execErr.message || 'Kết nối thất bại.',
      });
    }
  });

  app.post('/api/orca/environments/status', async (req, res) => {
    const selector = typeof req.body?.selector === 'string' ? req.body.selector.trim() : '';
    if (!isValidEnvName(selector)) {
      res.status(400).json({ ok: false, error: 'Selector không hợp lệ.' });
      return;
    }
    try {
      const { stdout } = await execFileAsync(
        ORCA_BIN,
        ['status', '--environment', selector, '--json'],
        {
          cwd: WORKSPACE_ROOT,
          timeout: 15000,
          env: { ...process.env, ORCA_USER_DATA_PATH: ORCA_DATA_DIR },
        }
      );
      const out = stripAnsi(stdout).trim();
      res.json({ ok: true, parsed: JSON.parse(out) });
    } catch (err) {
      const execErr = err as { stdout?: string; stderr?: string; message?: string };
      const rawOut = stripAnsi(String(execErr.stdout || '')).trim();
      let parsedErr: string | null = null;
      try {
        const parsed = JSON.parse(rawOut) as { error?: { message?: string } };
        parsedErr = parsed?.error?.message ?? null;
      } catch {
        parsedErr = null;
      }
      res.status(400).json({
        ok: false,
        error: parsedErr || stripAnsi(String(execErr.stderr || '')).trim() || execErr.message || 'Không kiểm tra được server từ xa.',
      });
    }
  });

  app.delete('/api/orca/environments/:selector', async (req, res) => {
    const selector = typeof req.params.selector === 'string' ? req.params.selector.trim() : '';
    if (!isValidEnvName(selector)) {
      res.status(400).json({ ok: false, error: 'Selector không hợp lệ.' });
      return;
    }
    try {
      await execFileAsync(
        ORCA_BIN,
        ['environment', 'rm', '--environment', selector, '--json'],
        {
          cwd: WORKSPACE_ROOT,
          timeout: 10000,
          env: { ...process.env, ORCA_USER_DATA_PATH: ORCA_DATA_DIR },
        }
      );
      res.json({ ok: true });
    } catch (err) {
      const execErr = err as { stdout?: string; stderr?: string; message?: string };
      res.status(400).json({
        ok: false,
        error: stripAnsi(String(execErr.stderr || execErr.stdout || '')).trim() || execErr.message || 'Không xóa được server.',
      });
    }
  });

  const distPath = path.join(WORKSPACE_ROOT, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(distPath, 'index.html'));

  const isOrcaConsoleAsset = (urlPath: string) =>
    urlPath === '/__orca' ||
    urlPath.startsWith('/__orca/') ||
    urlPath.startsWith('/@vite') ||
    urlPath.startsWith('/@fs/') ||
    urlPath.startsWith('/@id/') ||
    urlPath.startsWith('/@react-refresh') ||
    urlPath.startsWith('/src/') ||
    urlPath.startsWith('/node_modules/') ||
    urlPath.startsWith('/assets/');

  if (isProd) {
    app.use('/__orca', express.static(distPath));
    app.use('/assets', express.static(path.join(distPath, 'assets')));
    app.get(['/__orca', '/__orca/*'], (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use((req, res, next) => {
      if (!isOrcaConsoleAsset(req.path)) {
        next();
        return;
      }
      if (req.path === '/__orca' || req.path === '/__orca/') {
        req.url = '/index.html';
      }
      vite.middlewares(req, res, next);
    });
  }

  // Proxy all non-Orca routes (including /, /_next/*, etc.) to the Portfolio Next.js dev server.
  app.use((req, res) => {
    proxyHttpToPortfolio(req, res);
  });

  const server = http.createServer(app);

  // Proxy WebSocket upgrades to Portfolio (Next.js HMR) unless explicitly targeting Vite HMR.
  server.on('upgrade', (req, clientSocket, head) => {
    const reqUrl = req.url || '/';
    if (reqUrl.startsWith('/@vite') || reqUrl.startsWith('/__vite') || reqUrl.startsWith('/src/')) {
      return;
    }

    const upstream = net.connect(PORTFOLIO_PORT, '127.0.0.1', () => {
      let headerLines = `${req.method || 'GET'} ${reqUrl} HTTP/${req.httpVersion}\r\n`;
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        const key = req.rawHeaders[i];
        const value = req.rawHeaders[i + 1];
        if (key.toLowerCase() === 'host') {
          headerLines += `${key}: 127.0.0.1:${PORTFOLIO_PORT}\r\n`;
        } else {
          headerLines += `${key}: ${value}\r\n`;
        }
      }
      headerLines += '\r\n';
      upstream.write(headerLines);
      if (head && head.length > 0) {
        upstream.write(head);
      }
      upstream.pipe(clientSocket);
      clientSocket.pipe(upstream);
    });

    upstream.on('error', () => {
      clientSocket.destroy();
    });
    clientSocket.on('error', () => {
      upstream.destroy();
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[orca-headless-console] Listening on http://0.0.0.0:${PORT} (Portfolio on :${PORTFOLIO_PORT}, Orca console at /__orca)`);
    // Start Portfolio Next.js server in parallel with external Cloudflare Tunnel + Orca headless.
    ensurePortfolioRunning().catch((err) => {
      console.error('[orca-headless-console] Portfolio startup failed:', err);
    });
    (async () => {
      let pairingAddress = defaultPairingAddress();
      try {
        pairingAddress = await startTunnel(config.port);
      } catch (err) {
        console.error('[orca-headless-console] Tunnel failed, falling back to default:', err);
      }
      await startOrca({ pairingAddress });
    })().catch((err) => {
      console.error('[orca-headless-console] Failed during startup:', err);
    });
  });

  const handleShutdown = async () => {
    // Keep external detached cloudflared alive across Orca/server restarts so the tunnel URL does not change.
    await stopOrca();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 6000);
  };

  process.on('SIGTERM', handleShutdown);
  process.on('SIGINT', handleShutdown);
}

bootstrap().catch((err) => {
  console.error('[orca-headless-console] Fatal boot error:', err);
  process.exit(1);
});
