import {
  Activity,
  ChevronRight,
  Globe,
  Menu,
  Play,
  QrCode as QrIcon,
  RefreshCw,
  ScrollText,
  Server,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CopyButton } from './components/CopyButton';
import { QrCode } from './components/QrCode';
import type {
  CliResult,
  OrcaLogEntry,
  OrcaStatusResponse,
  PairingMode,
  RemoteEnvironment,
  ServerState,
} from './types/orca';

type NavTab = 'overview' | 'pairing' | 'remote' | 'logs' | 'cli' | 'deploy';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Activity }> = [
  { id: 'overview', label: 'Tổng quan', icon: Activity },
  { id: 'pairing', label: 'Ghép nối', icon: QrIcon },
  { id: 'remote', label: 'Server từ xa', icon: Globe },
  { id: 'logs', label: 'Nhật ký', icon: ScrollText },
  { id: 'cli', label: 'CLI Inspector', icon: Terminal },
  { id: 'deploy', label: 'Triển khai VPS', icon: Server },
];

const CLI_COMMANDS: Array<{ id: string; label: string; cmd: string; description: string }> = [
  { id: 'status', label: 'Trạng thái runtime', cmd: 'orca-ide status --json', description: 'Kiểm tra app, runtime và graph readiness.' },
  { id: 'skills-list', label: 'Danh sách skills', cmd: 'orca-ide skills list --json', description: 'Các skill guide đóng gói kèm bản v1.4.324.' },
  { id: 'skills-installed', label: 'Skills đã cài', cmd: 'orca-ide skills installed --json', description: 'Các selector skill đang cài đặt.' },
  { id: 'environment-list', label: 'Môi trường từ xa', cmd: 'orca-ide environment list --json', description: 'Các runtime Orca từ xa đã lưu.' },
  { id: 'host-list', label: 'Danh sách host', cmd: 'orca-ide host list --json', description: 'Các máy đích khả dụng.' },
  { id: 'mcp-list', label: 'MCP servers', cmd: 'orca-ide mcp list --json', description: 'Các máy chủ MCP đang cấu hình.' },
  { id: 'account-list', label: 'Tài khoản agent', cmd: 'orca-ide account list --json', description: 'Các tài khoản agent được quản lý trên host này.' },
];

function stateMeta(state: ServerState): { label: string; colorClass: string } {
  switch (state) {
    case 'running':
      return { label: 'Đang chạy', colorClass: 'text-[#22C55E]' };
    case 'starting':
      return { label: 'Đang khởi động', colorClass: 'text-[#F59E0B]' };
    case 'stopping':
      return { label: 'Đang dừng', colorClass: 'text-[#F59E0B]' };
    case 'error':
      return { label: 'Lỗi', colorClass: 'text-[#EF4444]' };
    default:
      return { label: 'Đã dừng', colorClass: 'text-[#9AA4B8]' };
  }
}

function formatUptime(sec: number): string {
  if (!sec || sec < 0) return '—';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}g ${m}p ${s}s`;
  if (m > 0) return `${m}p ${s}s`;
  return `${s}s`;
}

function formatLogTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('vi-VN', { hour12: false });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [status, setStatus] = useState<OrcaStatusResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [actionPending, setActionPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [logs, setLogs] = useState<OrcaLogEntry[]>([]);
  const [logStreamFilter, setLogStreamFilter] = useState<'all' | 'stdout' | 'stderr' | 'system'>('all');
  const [logQuery, setLogQuery] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const lastSeqRef = useRef(0);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const [draftMode, setDraftMode] = useState<PairingMode>('runtime');
  const [draftAddress, setDraftAddress] = useState('');
  const [draftPort, setDraftPort] = useState('6768');
  const [configInitialized, setConfigInitialized] = useState(false);
  const [pairPending, setPairPending] = useState(false);
  const [tunnelPending, setTunnelPending] = useState(false);

  const [cliSelected, setCliSelected] = useState<string>('status');
  const [cliLoading, setCliLoading] = useState(false);
  const [cliResult, setCliResult] = useState<CliResult | null>(null);

  const [remoteEnvs, setRemoteEnvs] = useState<RemoteEnvironment[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteName, setRemoteName] = useState('remote-orca');
  const [remoteCode, setRemoteCode] = useState('');
  const [remotePending, setRemotePending] = useState(false);
  const [remoteFeedback, setRemoteFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [remoteStatusPreview, setRemoteStatusPreview] = useState<{ selector: string; data: unknown } | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/orca/status', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as OrcaStatusResponse;
      setStatus(data);
      setStatusError(null);
      if (!configInitialized) {
        setDraftMode(data.config.mode);
        setDraftAddress(data.config.pairingAddress);
        setDraftPort(String(data.config.port));
        setConfigInitialized(true);
      } else if (data.tunnel?.url && (!draftAddress || draftAddress.includes('ais-dev-') || draftAddress.includes('ais-pre-'))) {
        setDraftAddress(data.tunnel.url);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Không kết nối được backend.');
    }
  }, [configInitialized, draftAddress]);

  const handleTunnelAction = async (action: 'start' | 'stop', rotate = false) => {
    setTunnelPending(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/orca/tunnel/${action}`, {
        method: 'POST',
        headers: action === 'start' ? { 'Content-Type': 'application/json' } : undefined,
        body: action === 'start' ? JSON.stringify({ rotate }) : undefined,
      });
      const data = (await res.json()) as { ok: boolean; error?: string; status?: OrcaStatusResponse };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Thao tác tunnel thất bại.');
      }
      if (data.status) {
        setStatus(data.status);
        if (action === 'start' && data.status.tunnel?.url) {
          setDraftAddress(data.status.tunnel.url);
        }
      }
      await fetchLogs();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Thao tác tunnel thất bại.');
    } finally {
      setTunnelPending(false);
    }
  };

  const fetchRemoteEnvs = useCallback(async () => {
    setRemoteLoading(true);
    try {
      const res = await fetch('/api/orca/environments', { cache: 'no-store' });
      const data = (await res.json()) as { ok: boolean; environments?: RemoteEnvironment[] };
      if (res.ok && data.ok) {
        setRemoteEnvs(data.environments ?? []);
      }
    } catch {
      // ignore transient errors
    } finally {
      setRemoteLoading(false);
    }
  }, []);

  const handleAddRemoteEnv = async (e: React.FormEvent) => {
    e.preventDefault();
    setRemotePending(true);
    setRemoteFeedback(null);
    try {
      const res = await fetch('/api/orca/environments/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: remoteName.trim(), pairingCode: remoteCode.trim() }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Không kết nối được server từ xa.');
      }
      setRemoteFeedback({ ok: true, text: `Đã kết nối và lưu "${remoteName.trim()}".` });
      setRemoteCode('');
      await fetchRemoteEnvs();
    } catch (err) {
      setRemoteFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Không kết nối được server từ xa.',
      });
    } finally {
      setRemotePending(false);
    }
  };

  const handleCheckRemoteStatus = async (selector: string) => {
    setRemotePending(true);
    setRemoteFeedback(null);
    try {
      const res = await fetch('/api/orca/environments/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selector }),
      });
      const data = (await res.json()) as { ok: boolean; parsed?: unknown; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Không kiểm tra được trạng thái server.');
      }
      setRemoteStatusPreview({ selector, data: data.parsed });
    } catch (err) {
      setRemoteFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Không kiểm tra được trạng thái server.',
      });
    } finally {
      setRemotePending(false);
    }
  };

  const handleRemoveRemoteEnv = async (selector: string) => {
    setRemotePending(true);
    setRemoteFeedback(null);
    try {
      const res = await fetch(`/api/orca/environments/${encodeURIComponent(selector)}`, { method: 'DELETE' });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Không xóa được server.');
      }
      if (remoteStatusPreview?.selector === selector) {
        setRemoteStatusPreview(null);
      }
      await fetchRemoteEnvs();
    } catch (err) {
      setRemoteFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Không xóa được server.',
      });
    } finally {
      setRemotePending(false);
    }
  };

  const fetchLogs = useCallback(async () => {
    try {
      const res = await fetch(`/api/orca/logs?after=${lastSeqRef.current}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { latestSeq: number; entries: OrcaLogEntry[] };
      if (data.latestSeq < lastSeqRef.current) {
        lastSeqRef.current = data.latestSeq;
        setLogs(data.entries);
        return;
      }
      if (data.entries.length > 0) {
        lastSeqRef.current = data.latestSeq;
        setLogs((prev) => [...prev, ...data.entries].slice(-400));
      }
    } catch {
      // Transient polling failures are recovered on the next tick.
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
    void fetchLogs();
    const statusTimer = setInterval(() => void fetchStatus(), 2000);
    const logsTimer = setInterval(() => void fetchLogs(), 2000);
    return () => {
      clearInterval(statusTimer);
      clearInterval(logsTimer);
    };
  }, [fetchStatus, fetchLogs]);

  useEffect(() => {
    if (activeTab === 'remote') {
      void fetchRemoteEnvs();
    }
  }, [activeTab, fetchRemoteEnvs]);

  useEffect(() => {
    if (activeTab === 'logs' && autoScroll) {
      logEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [logs, activeTab, autoScroll]);

  const runServerAction = async (
    endpoint: '/api/orca/start' | '/api/orca/stop' | '/api/orca/restart',
    body?: Record<string, unknown>
  ) => {
    setActionPending(true);
    setActionError(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = (await res.json()) as { ok: boolean; error?: string; status?: OrcaStatusResponse };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Thao tác thất bại.');
      }
      if (data.status) setStatus(data.status);
      await fetchLogs();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Thao tác thất bại.');
    } finally {
      setActionPending(false);
    }
  };

  const handleApplyPairingConfig = async (modeOverride?: PairingMode) => {
    const mode = modeOverride ?? draftMode;
    setDraftMode(mode);
    const parsedPort = Number(draftPort);
    await runServerAction('/api/orca/restart', {
      mode,
      port: Number.isFinite(parsedPort) ? parsedPort : 6768,
      pairingAddress: draftAddress.trim(),
      allowPublic: true,
    });
  };

  const handleIssueFreshPairing = async () => {
    setPairPending(true);
    setActionError(null);
    try {
      const cmd = draftMode === 'mobile' ? 'pair-mobile' : 'pair-runtime';
      const res = await fetch('/api/orca/cli', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: cmd }),
      });
      const data = (await res.json()) as CliResult;
      if (!data.ok) {
        throw new Error(data.stderr || data.error || 'Không tạo được mã ghép nối mới.');
      }
      await fetchStatus();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không tạo được mã ghép nối mới.');
    } finally {
      setPairPending(false);
    }
  };

  const handleClearLogs = async () => {
    try {
      await fetch('/api/orca/logs', { method: 'DELETE' });
      setLogs([]);
    } catch {
      // ignore
    }
  };

  const runCliCommand = async (commandId: string) => {
    setCliSelected(commandId);
    setCliLoading(true);
    setCliResult(null);
    try {
      const res = await fetch('/api/orca/cli', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: commandId }),
      });
      const data = (await res.json()) as CliResult;
      setCliResult(data);
    } catch (err) {
      setCliResult({
        ok: false,
        command: commandId,
        durationMs: 0,
        stdout: '',
        stderr: '',
        error: err instanceof Error ? err.message : 'Lỗi gọi API.',
      });
    } finally {
      setCliLoading(false);
    }
  };

  const filteredLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    return logs.filter((entry) => {
      if (logStreamFilter !== 'all' && entry.stream !== logStreamFilter) return false;
      if (q && !entry.message.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [logs, logStreamFilter, logQuery]);

  const currentState: ServerState = status?.state ?? 'stopped';
  const currentMeta = stateMeta(currentState);
  const ready = status?.ready ?? null;
  const terminalDaemon = ready?.health?.terminalDaemon;
  const pairingUrl = ready?.pairing?.url ?? '';
  const activeTabLabel = NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Tổng quan';

  const vpsInstallScript = `arch=$(uname -m | sed 's/x86_64/x64/; s/aarch64/arm64/')
base="https://github.com/stablyai/orca/releases/latest/download"
mkdir -p /opt/orca && cd /opt/orca
curl -fsSLO "$base/orca-server-linux-$arch.tar.gz" \\
     -O "$base/orca-server-sha256sums.txt"
sha256sum --check --ignore-missing orca-server-sha256sums.txt
tar -xzf "orca-server-linux-$arch.tar.gz"`;

  const vpsRunCmd = `ORCA_USER_DATA_PATH=/var/lib/orca \\
  /opt/orca/orca-server-${status?.version.orca ?? '1.4.324'}-linux-x64/bin/orca-ide serve \\
  --port 6768 \\
  --bind 127.0.0.1`;

  const vpsSystemdUnit = `[Unit]
Description=Orca Headless Server (orcad)
After=network.target

[Service]
Type=simple
User=orca
Environment=ORCA_USER_DATA_PATH=/var/lib/orca
ExecStart=/opt/orca/orca-server-${status?.version.orca ?? '1.4.324'}-linux-x64/bin/orca-ide serve --port 6768 --bind 127.0.0.1 --supervise
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target`;

  const sshTunnelCmd = `ssh -N -L 6768:127.0.0.1:6768 user@your-vps-ip`;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between px-4 py-5">
      <div>
        <div className="mb-8 px-2">
          <div className="text-[15px] font-semibold tracking-tight text-[#F1F5F9]">Orca Headless</div>
          <div className="mt-1 text-xs text-[#7F8B9F] tabular-nums">
            {status ? `${status.version.releaseTag} · ${status.version.target}` : 'Đang kiểm tra…'}
          </div>
        </div>

        <nav className="space-y-1" aria-label="Điều hướng chính">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#171D28] text-[#F8FAFC]'
                    : 'text-[#8F9BB0] hover:bg-[#131720] hover:text-[#E2E8F0]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-[#1C212B] pt-4 px-2 text-xs text-[#737F93]">
        <div>orcad {status?.version.orcad ?? '—'}</div>
        <div className="mt-1 font-mono text-[11px] text-[#5E697D] tabular-nums">
          Node {status?.version.node ?? '—'}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#0B0D11] text-[#E6EAF2]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:block lg:w-60 border-r border-[#1C212B] bg-[#0D1016]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[80vw] border-r border-[#1C212B] bg-[#0D1016]">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 rounded-md p-1.5 text-[#8F9BB0] hover:bg-[#171D28] hover:text-white cursor-pointer"
              aria-label="Đóng menu"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#1C212B] bg-[#0B0D11]/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#9AA4B8] hover:bg-[#161B24] hover:text-white lg:hidden cursor-pointer shrink-0"
              aria-label="Mở menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="hidden sm:inline text-[#7F8B9F] whitespace-nowrap">Orca Headless</span>
            <ChevronRight className="hidden sm:inline h-3.5 w-3.5 text-[#4B5568] shrink-0" />
            <span className="truncate font-medium text-[#F1F5F9]">{activeTabLabel}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className={`hidden sm:inline text-xs font-medium whitespace-nowrap ${currentMeta.colorClass}`}>
              {currentMeta.label}
            </span>
            <button
              type="button"
              disabled={actionPending}
              onClick={() => void runServerAction('/api/orca/restart')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#262E3D] bg-[#141922] px-3 py-1.5 text-xs font-medium text-[#D1D7E3] transition-colors hover:border-[#39455A] hover:bg-[#1C2330] hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${actionPending ? 'animate-spin' : ''}`} />
              <span>Khởi động lại</span>
            </button>
            {currentState === 'running' || currentState === 'starting' ? (
              <button
                type="button"
                disabled={actionPending}
                onClick={() => void runServerAction('/api/orca/stop')}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#2A171B] border border-[#5B232C] px-3 py-1.5 text-xs font-medium text-[#FCA5A5] transition-colors hover:bg-[#3A1E24] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Dừng</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={actionPending}
                onClick={() => void runServerAction('/api/orca/start')}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Khởi động</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {(statusError || actionError || status?.lastError) && (
            <div className="mb-6 rounded-md border border-[#5B232C] bg-[#1A1114] px-4 py-3 text-sm text-[#FCA5A5]">
              {actionError || statusError || status?.lastError}
            </div>
          )}

          {activeTab === 'overview' && (
            <div className="space-y-8">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">
                  Máy chủ headless Orca
                </h1>
                <p className="mt-1.5 text-sm text-[#8F9BB0]">
                  Đã cài đặt gói chính thức <span className="font-mono text-[#CBD5E1]">orca-server-linux-x64.tar.gz</span>{' '}
                  ({status?.version.releaseTag ?? 'v1.4.324'}), đã xác thực SHA-256 và vận hành trực tiếp tiến trình{' '}
                  <span className="font-mono text-[#CBD5E1]">orcad</span> không cần GUI.
                </p>
              </div>

              {/* 4-Column Metric Strip */}
              <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-[#1C212B] bg-[#1C212B] sm:grid-cols-2 lg:grid-cols-4">
                <div className="bg-[#11141B] p-5">
                  <div className="text-xs text-[#7F8B9F]">Trạng thái</div>
                  <div className={`mt-2 text-lg font-semibold ${currentMeta.colorClass}`}>
                    {currentMeta.label}
                  </div>
                  <div className="mt-1 font-mono text-xs text-[#6B768B] tabular-nums">
                    PID {status?.pid ?? '—'} · Uptime {formatUptime(status?.uptimeSec ?? 0)}
                  </div>
                </div>

                <div className="bg-[#11141B] p-5">
                  <div className="text-xs text-[#7F8B9F]">Cổng nội bộ</div>
                  <div className="mt-2 font-mono text-lg font-semibold text-[#F8FAFC] tabular-nums">
                    {status?.config.port ?? 6768}
                  </div>
                  <div className="mt-1 text-xs text-[#6B768B]">
                    Chế độ {status?.config.mode === 'mobile' ? 'mobile-pairing' : 'runtime'} · allow-public
                  </div>
                </div>

                <div className="bg-[#11141B] p-5">
                  <div className="text-xs text-[#7F8B9F]">Terminal Daemon (PTY)</div>
                  <div className="mt-2 text-lg font-semibold text-[#F8FAFC]">
                    {terminalDaemon?.selfTest?.verdict === 'healthy'
                      ? 'Healthy'
                      : terminalDaemon?.state ?? 'Chờ dữ liệu'}
                  </div>
                  <div className="mt-1 font-mono text-xs text-[#6B768B] tabular-nums">
                    {terminalDaemon?.selfTest?.durationMs !== undefined
                      ? `pty-spawn ${terminalDaemon.selfTest.durationMs}ms · PID ${terminalDaemon.pid ?? '—'}`
                      : 'Chưa nhận báo cáo'}
                  </div>
                </div>

                <div className="bg-[#11141B] p-5">
                  <div className="text-xs text-[#7F8B9F]">Lưu trữ trạng thái</div>
                  <div className="mt-2 text-lg font-semibold text-[#F8FAFC]">
                    {ready?.health?.profileStateAuthority?.backend?.toUpperCase() ?? 'SQLite'}
                  </div>
                  <div className="mt-1 font-mono text-xs text-[#6B768B]">
                    {ready?.health?.profileStateAuthority?.authority_mode ?? 'Khởi tạo cục bộ'}
                  </div>
                </div>
              </div>

              {/* Active Pairing Strip */}
              <section className="rounded-lg border border-[#1C212B] bg-[#11141B] p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-[#F8FAFC]">Liên kết ghép nối hiện tại</h2>
                    <p className="mt-1 text-xs text-[#8F9BB0]">
                      Dùng trong Orca Desktop (File → Connect to Remote) hoặc ứng dụng di động Orca.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {pairingUrl && <CopyButton value={pairingUrl} label="Sao chép link" />}
                    <button
                      type="button"
                      onClick={() => setActiveTab('pairing')}
                      className="rounded-md border border-[#262E3D] bg-[#161B24] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:bg-[#1E2532] whitespace-nowrap cursor-pointer"
                    >
                      Mở QR & cấu hình
                    </button>
                  </div>
                </div>
                <div className="mt-4 overflow-x-auto rounded-md border border-[#1E2530] bg-[#0B0D11] px-3.5 py-2.5 font-mono text-xs text-[#CBD5E1]">
                  {pairingUrl || (currentState === 'starting' ? 'Đang khởi tạo mã ghép nối…' : 'Chưa có liên kết (khởi động máy chủ để cấp mã).')}
                </div>
              </section>

              {/* Runtime Details Table */}
              <section className="overflow-hidden rounded-lg border border-[#1C212B] bg-[#11141B]">
                <div className="border-b border-[#1C212B] px-6 py-4">
                  <h2 className="text-base font-semibold text-[#F8FAFC]">Thông số runtime đã xác thực</h2>
                </div>
                <div className="divide-y divide-[#1C212B] text-sm">
                  {[
                    ['Phiên bản Orca', status?.version.orca ?? '—'],
                    ['Phiên bản orcad', ready?.health?.buildVersion ?? status?.version.orcad ?? '—'],
                    ['Node runtime đi kèm', `${status?.version.node ?? '—'}${ready?.health?.nodeAbi ? ` (ABI ${ready.health.nodeAbi})` : ''}`],
                    ['Runtime ID', ready?.runtimeId ?? '—'],
                    ['Bound Endpoint', ready?.boundEndpoint ?? '—'],
                    ['Advertised Endpoint', ready?.advertisedEndpoint ?? '—'],
                    ['Thư mục cài đặt', status?.installPath ?? '—'],
                    ['Thư mục dữ liệu', status?.dataPath ?? '—'],
                    ['SHA-256 archive', status?.version.sha256 ?? '—'],
                  ].map(([label, value]) => (
                    <div key={label} className="grid grid-cols-1 gap-1 px-6 py-3 sm:grid-cols-3 sm:gap-4">
                      <div className="text-xs font-medium text-[#7F8B9F] sm:text-sm">{label}</div>
                      <div className="break-all font-mono text-xs text-[#E2E8F0] sm:col-span-2 sm:text-[13px] tabular-nums">
                        {value}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'pairing' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Ghép nối thiết bị</h1>
                <p className="mt-1.5 text-sm text-[#8F9BB0]">
                  Chuyển đổi giữa chế độ ghép nối Desktop (<span className="font-mono">runtime</span>) và Di động (
                  <span className="font-mono">mobile-pairing</span>).
                </p>
              </div>

              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-5">
                <section className="space-y-5 rounded-lg border border-[#1C212B] bg-[#11141B] p-6 lg:col-span-3">
                  <div>
                    <label className="mb-2 block text-xs font-medium text-[#9AA4B8]">Chế độ ghép nối</label>
                    <div className="inline-flex rounded-md border border-[#232A36] bg-[#0B0D11] p-1">
                      <button
                        type="button"
                        onClick={() => void handleApplyPairingConfig('runtime')}
                        className={`rounded px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          draftMode === 'runtime'
                            ? 'bg-[#1E2635] text-white'
                            : 'text-[#8F9BB0] hover:text-[#E2E8F0]'
                        }`}
                      >
                        Desktop (Runtime)
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleApplyPairingConfig('mobile')}
                        className={`rounded px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          draftMode === 'mobile'
                            ? 'bg-[#1E2635] text-white'
                            : 'text-[#8F9BB0] hover:text-[#E2E8F0]'
                        }`}
                      >
                        Di động (Mobile QR)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label htmlFor="pairing-address" className="mb-1.5 block text-xs font-medium text-[#9AA4B8]">
                        Pairing address (tùy chọn)
                      </label>
                      <input
                        id="pairing-address"
                        type="text"
                        value={draftAddress}
                        onChange={(e) => setDraftAddress(e.target.value)}
                        placeholder="wss://example.com hoặc IP Tailscale"
                        className="w-full rounded-md border border-[#262E3D] bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#F1F5F9] placeholder-[#525E73] focus:border-[#3B82F6] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="orca-port" className="mb-1.5 block text-xs font-medium text-[#9AA4B8]">
                        Cổng nội bộ
                      </label>
                      <input
                        id="orca-port"
                        type="number"
                        min={1024}
                        max={65535}
                        value={draftPort}
                        onChange={(e) => setDraftPort(e.target.value)}
                        className="w-full rounded-md border border-[#262E3D] bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#F1F5F9] tabular-nums focus:border-[#3B82F6] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={actionPending}
                      onClick={() => void handleApplyPairingConfig()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      Áp dụng & khởi động lại
                    </button>
                    <button
                      type="button"
                      disabled={pairPending || currentState !== 'running'}
                      onClick={() => void handleIssueFreshPairing()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#262E3D] bg-[#161B24] px-4 py-2 text-xs font-medium text-[#E2E8F0] transition-colors hover:bg-[#1E2532] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      {pairPending ? 'Đang cấp…' : 'Cấp mã mới không khởi động lại'}
                    </button>
                  </div>

                  <div className="border-t border-[#1C212B] pt-5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#9AA4B8]">Pairing URL</span>
                      {pairingUrl && <CopyButton value={pairingUrl} />}
                    </div>
                    <div className="break-all rounded-md border border-[#1E2530] bg-[#0B0D11] p-3 font-mono text-xs text-[#CBD5E1]">
                      {pairingUrl || 'Khởi động máy chủ để nhận pairing URL.'}
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-2 text-xs text-[#7F8B9F] sm:grid-cols-2">
                      <div>
                        Device ID: <span className="font-mono text-[#CBD5E1]">{ready?.pairing?.deviceId ?? '—'}</span>
                      </div>
                      <div>
                        Scope: <span className="font-mono text-[#CBD5E1]">{ready?.pairing?.scope ?? '—'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-md border border-[#1E2A3A] bg-[#0F1621] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-medium text-[#E2E8F0]">
                          Cloudflare Tunnel ngoài Orca{' '}
                          <span
                            className={`ml-1.5 ${
                              status?.tunnel?.state === 'running'
                                ? 'text-[#22C55E]'
                                : status?.tunnel?.state === 'starting'
                                ? 'text-[#F59E0B]'
                                : status?.tunnel?.state === 'error'
                                ? 'text-[#EF4444]'
                                : 'text-[#7F8B9F]'
                            }`}
                          >
                            {status?.tunnel?.state === 'running'
                              ? `· Đã kết nối (PID ${status?.tunnel?.pid ?? '—'})`
                              : status?.tunnel?.state === 'starting'
                              ? '· Đang mở…'
                              : status?.tunnel?.state === 'error'
                              ? '· Lỗi'
                              : '· Đã tắt'}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-[#93C5FD]">
                          {status?.tunnel?.url ?? 'Chưa có địa chỉ tunnel'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {status?.tunnel?.url && <CopyButton value={status.tunnel.url} label="Chép URL" />}
                        {status?.tunnel?.state === 'running' || status?.tunnel?.state === 'starting' ? (
                          <>
                            <button
                              type="button"
                              disabled={tunnelPending}
                              onClick={() => void handleTunnelAction('start', true)}
                              className="rounded-md border border-[#2A374C] bg-[#162030] px-2.5 py-1.5 text-xs font-medium text-[#E2E8F0] hover:bg-[#1E2C42] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                            >
                              Tạo URL mới
                            </button>
                            <button
                              type="button"
                              disabled={tunnelPending}
                              onClick={() => void handleTunnelAction('stop')}
                              className="rounded-md border border-[#5B232C] bg-[#241418] px-2.5 py-1.5 text-xs font-medium text-[#FCA5A5] hover:bg-[#321B21] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                            >
                              Đóng
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={tunnelPending}
                            onClick={() => void handleTunnelAction('start', false)}
                            className="rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                          >
                            {tunnelPending ? 'Đang mở…' : 'Mở Cloudflare Tunnel'}
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-2.5 text-[11px] leading-relaxed text-[#8DA0B8]">
                      Tiến trình <span className="font-mono">cloudflared</span> chạy tách biệt bên ngoài{' '}
                      <span className="font-mono">orcad</span> và backend Node nên URL được giữ nguyên khi Orca hoặc ứng
                      dụng khởi động lại. Link chỉ đổi nếu bạn bấm <strong>Tạo URL mới</strong> hoặc sandbox bị reset.
                    </p>
                    {status?.tunnel?.error && (
                      <p className="mt-1.5 text-[11px] text-[#FCA5A5]">{status.tunnel.error}</p>
                    )}
                  </div>
                </section>

                <section className="flex flex-col items-center rounded-lg border border-[#1C212B] bg-[#11141B] p-6 text-center lg:col-span-2">
                  <h2 className="text-sm font-semibold text-[#F8FAFC]">Mã QR ghép nối</h2>
                  <p className="mt-1 mb-5 text-xs text-[#8F9BB0]">
                    Quét bằng ứng dụng Orca trên iOS hoặc Android.
                  </p>
                  {pairingUrl ? (
                    <QrCode value={pairingUrl} size={220} />
                  ) : (
                    <div className="flex h-[240px] w-[240px] items-center justify-center rounded-lg border border-[#232A36] bg-[#0B0D11] px-4 text-xs text-[#7F8B9F]">
                      Chưa có pairing URL để tạo mã QR.
                    </div>
                  )}
                  <p className="mt-5 text-left text-xs leading-relaxed text-[#7F8B9F]">
                    Lưu ý: Mỗi lần khởi động lại <span className="font-mono">orca-ide serve</span> sẽ cấp một liên kết
                    mới và thu hồi liên kết chưa sử dụng trước đó.
                  </p>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'remote' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Kết nối Server Orca từ xa</h1>
                <p className="mt-1.5 text-sm text-[#8F9BB0]">
                  Thêm và quản lý các máy chủ Orca khác bằng mã ghép nối <span className="font-mono">orca://pair?code=...</span>.
                </p>
              </div>

              <form
                onSubmit={handleAddRemoteEnv}
                className="space-y-4 rounded-lg border border-[#1C212B] bg-[#11141B] p-6"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                  <div className="sm:col-span-1">
                    <label htmlFor="remote-name" className="mb-1.5 block text-xs font-medium text-[#9AA4B8]">
                      Tên định danh
                    </label>
                    <input
                      id="remote-name"
                      type="text"
                      required
                      value={remoteName}
                      onChange={(e) => setRemoteName(e.target.value)}
                      placeholder="vps-prod"
                      className="w-full rounded-md border border-[#262E3D] bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#F1F5F9] placeholder-[#525E73] focus:border-[#3B82F6] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label htmlFor="remote-code" className="mb-1.5 block text-xs font-medium text-[#9AA4B8]">
                      Pairing code (orca://pair?code=...)
                    </label>
                    <input
                      id="remote-code"
                      type="text"
                      required
                      value={remoteCode}
                      onChange={(e) => setRemoteCode(e.target.value)}
                      placeholder="orca://pair?code=..."
                      className="w-full rounded-md border border-[#262E3D] bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#F1F5F9] placeholder-[#525E73] focus:border-[#3B82F6] focus:outline-none"
                    />
                  </div>
                </div>

                {remoteFeedback && (
                  <div
                    className={`rounded-md border px-3.5 py-2.5 text-xs ${
                      remoteFeedback.ok
                        ? 'border-[#1E3A2A] bg-[#0F1B15] text-[#86EFAC]'
                        : 'border-[#5B232C] bg-[#1A1114] text-[#FCA5A5]'
                    }`}
                  >
                    {remoteFeedback.text}
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={remotePending}
                    className="rounded-md bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    {remotePending ? 'Đang kết nối…' : 'Kết nối & Lưu server'}
                  </button>
                  <button
                    type="button"
                    disabled={remoteLoading}
                    onClick={() => void fetchRemoteEnvs()}
                    className="rounded-md border border-[#262E3D] bg-[#161B24] px-3.5 py-2 text-xs font-medium text-[#D1D7E3] hover:bg-[#1E2532] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    Làm mới danh sách
                  </button>
                </div>
              </form>

              <section className="overflow-hidden rounded-lg border border-[#1C212B] bg-[#11141B]">
                <div className="border-b border-[#1C212B] px-6 py-4">
                  <h2 className="text-base font-semibold text-[#F8FAFC]">Danh sách server đã kết nối</h2>
                </div>
                {remoteLoading && remoteEnvs.length === 0 ? (
                  <div className="px-6 py-8 text-center text-xs text-[#7F8B9F]">Đang tải danh sách…</div>
                ) : remoteEnvs.length === 0 ? (
                  <div className="px-6 py-8 text-center text-xs text-[#7F8B9F]">
                    Chưa có server Orca từ xa nào được lưu. Dán mã <span className="font-mono">orca://pair?code=...</span> ở
                    trên để ghép nối.
                  </div>
                ) : (
                  <div className="divide-y divide-[#1C212B]">
                    {remoteEnvs.map((env, idx) => {
                      const selector = String(env.name || env.id || idx);
                      const endpoint = String(env.endpoint || env.url || '—');
                      return (
                        <div
                          key={selector}
                          className="flex flex-wrap items-center justify-between gap-4 px-6 py-4"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[#F1F5F9]">{selector}</div>
                            <div className="mt-0.5 break-all font-mono text-xs text-[#7F8B9F]">{endpoint}</div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={remotePending}
                              onClick={() => void handleCheckRemoteStatus(selector)}
                              className="rounded-md border border-[#262E3D] bg-[#161B24] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:bg-[#1E2532] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                            >
                              Kiểm tra trạng thái
                            </button>
                            <button
                              type="button"
                              disabled={remotePending}
                              onClick={() => void handleRemoveRemoteEnv(selector)}
                              className="rounded-md border border-[#5B232C] bg-[#241418] px-3 py-1.5 text-xs font-medium text-[#FCA5A5] hover:bg-[#321B21] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                            >
                              Gỡ
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {remoteStatusPreview && (
                <section className="overflow-hidden rounded-lg border border-[#1C212B] bg-[#080A0E]">
                  <div className="flex items-center justify-between border-b border-[#1C212B] bg-[#11141B] px-4 py-3">
                    <span className="font-mono text-xs text-[#CBD5E1]">
                      orca-ide status --environment {remoteStatusPreview.selector} --json
                    </span>
                    <CopyButton value={JSON.stringify(remoteStatusPreview.data, null, 2)} />
                  </div>
                  <pre className="max-h-96 overflow-auto p-4 font-mono text-xs leading-6 text-[#DCE2EC]">
                    {JSON.stringify(remoteStatusPreview.data, null, 2)}
                  </pre>
                </section>
              )}
            </div>
          )}

          {activeTab === 'logs' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Nhật ký tiến trình</h1>
                  <p className="mt-1 text-xs text-[#8F9BB0] tabular-nums">
                    Đang hiển thị {filteredLogs.length} / {logs.length} dòng từ <span className="font-mono">orca-ide serve</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={logQuery}
                    onChange={(e) => setLogQuery(e.target.value)}
                    placeholder="Lọc nội dung…"
                    className="w-48 rounded-md border border-[#262E3D] bg-[#11141B] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#5A667C] focus:border-[#3B82F6] focus:outline-none"
                  />
                  <div className="inline-flex rounded-md border border-[#232A36] bg-[#11141B] p-0.5">
                    {(['all', 'stdout', 'stderr', 'system'] as const).map((stream) => (
                      <button
                        key={stream}
                        type="button"
                        onClick={() => setLogStreamFilter(stream)}
                        className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          logStreamFilter === stream
                            ? 'bg-[#1E2635] text-white'
                            : 'text-[#8F9BB0] hover:text-[#E2E8F0]'
                        }`}
                      >
                        {stream === 'all' ? 'Tất cả' : stream}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setAutoScroll((prev) => !prev)}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      autoScroll
                        ? 'border-[#2E4870] bg-[#162133] text-[#93C5FD]'
                        : 'border-[#262E3D] bg-[#11141B] text-[#8F9BB0]'
                    }`}
                  >
                    Tự cuộn: {autoScroll ? 'Bật' : 'Tắt'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleClearLogs()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#262E3D] bg-[#11141B] px-2.5 py-1.5 text-xs font-medium text-[#9AA4B8] hover:bg-[#1A202C] hover:text-white whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Xóa</span>
                  </button>
                </div>
              </div>

              <div className="h-[540px] overflow-y-auto rounded-lg border border-[#1C212B] bg-[#080A0E] p-4 font-mono text-xs leading-6">
                {filteredLogs.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-[#647085]">
                    Không có dòng nhật ký phù hợp.
                  </div>
                ) : (
                  <div className="space-y-1">
                    {filteredLogs.map((entry) => (
                      <div key={entry.seq} className="flex items-start gap-3">
                        <span className="shrink-0 text-[#525E73] tabular-nums">{formatLogTime(entry.ts)}</span>
                        <span
                          className={`w-14 shrink-0 ${
                            entry.stream === 'stderr'
                              ? 'text-[#FCA5A5]'
                              : entry.stream === 'system'
                              ? 'text-[#93C5FD]'
                              : 'text-[#86EFAC]'
                          }`}
                        >
                          {entry.stream}
                        </span>
                        <span className="min-w-0 flex-1 break-words whitespace-pre-wrap text-[#DCE2EC]">
                          {entry.message}
                        </span>
                      </div>
                    ))}
                    <div ref={logEndRef} />
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'cli' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">CLI Inspector</h1>
                <p className="mt-1.5 text-sm text-[#8F9BB0]">
                  Chạy các lệnh chỉ-đọc được cho phép trên binary{' '}
                  <span className="font-mono">{status?.installPath ?? '/tmp/orca-server'}/bin/orca-ide</span>.
                </p>
              </div>

              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
                <div className="overflow-hidden rounded-lg border border-[#1C212B] bg-[#11141B] divide-y divide-[#1C212B]">
                  {CLI_COMMANDS.map((item) => {
                    const selected = cliSelected === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={cliLoading}
                        onClick={() => void runCliCommand(item.id)}
                        className={`block w-full px-4 py-3.5 text-left transition-colors cursor-pointer disabled:opacity-60 ${
                          selected ? 'bg-[#171E2A]' : 'hover:bg-[#141923]'
                        }`}
                      >
                        <div className="text-sm font-medium text-[#F1F5F9]">{item.label}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-[#78A6F7]">{item.cmd}</div>
                        <div className="mt-1 text-xs text-[#7F8B9F]">{item.description}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="overflow-hidden rounded-lg border border-[#1C212B] bg-[#080A0E] lg:col-span-2">
                  <div className="flex items-center justify-between gap-2 border-b border-[#1C212B] bg-[#11141B] px-4 py-3">
                    <div className="min-w-0 truncate font-mono text-xs text-[#CBD5E1]">
                      {cliResult?.command ?? 'Chọn một lệnh bên trái để thực thi'}
                    </div>
                    {cliResult && (
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[11px] text-[#7F8B9F] tabular-nums">
                          {cliResult.durationMs}ms
                        </span>
                        <CopyButton
                          value={
                            cliResult.parsed
                              ? JSON.stringify(cliResult.parsed, null, 2)
                              : cliResult.stdout || cliResult.stderr || cliResult.error || ''
                          }
                        />
                      </div>
                    )}
                  </div>
                  <pre className="h-[460px] overflow-auto p-4 font-mono text-xs leading-6 text-[#DCE2EC]">
                    {cliLoading
                      ? 'Đang chạy lệnh…'
                      : !cliResult
                      ? 'Kết quả JSON / stdout sẽ hiển thị tại đây.'
                      : cliResult.parsed
                      ? JSON.stringify(cliResult.parsed, null, 2)
                      : [cliResult.stdout, cliResult.stderr, cliResult.error].filter(Boolean).join('\n\n') ||
                        '(Không có đầu ra)'}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'deploy' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Triển khai trên Linux VPS</h1>
                <p className="mt-1.5 text-sm text-[#8F9BB0]">
                  Lệnh cài đặt và chạy độc lập gói headless chính thức (không cần Electron, GTK hay Xvfb).
                </p>
              </div>

              {[
                {
                  title: '1. Tải về, xác thực SHA-256 và giải nén',
                  code: vpsInstallScript,
                },
                {
                  title: '2. Chạy thử bản headless (bind loopback)',
                  code: vpsRunCmd,
                },
                {
                  title: '3. Chuyển tiếp cổng an toàn qua SSH từ máy cá nhân',
                  code: sshTunnelCmd,
                },
                {
                  title: '4. File dịch vụ systemd (/etc/systemd/system/orca.service)',
                  code: vpsSystemdUnit,
                },
              ].map((block) => (
                <section key={block.title} className="overflow-hidden rounded-lg border border-[#1C212B] bg-[#11141B]">
                  <div className="flex items-center justify-between gap-3 border-b border-[#1C212B] px-5 py-3.5">
                    <h2 className="text-sm font-medium text-[#F1F5F9]">{block.title}</h2>
                    <CopyButton value={block.code} />
                  </div>
                  <pre className="overflow-x-auto bg-[#080A0E] p-4 font-mono text-xs leading-6 text-[#CBD5E1]">
                    {block.code}
                  </pre>
                </section>
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
