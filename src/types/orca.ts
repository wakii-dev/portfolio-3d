export type ServerState = 'stopped' | 'starting' | 'running' | 'stopping' | 'error';
export type TunnelState = 'stopped' | 'starting' | 'running' | 'error';
export type PairingMode = 'runtime' | 'mobile';

export interface OrcaVersionInfo {
  orca: string;
  orcad: string;
  node: string;
  target: string;
  releaseTag: string;
  sha256: string;
}

export interface OrcaConfig {
  mode: PairingMode;
  port: number;
  pairingAddress: string;
  allowPublic: boolean;
}

export interface OrcaReadyPayload {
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

export interface OrcaStatusResponse {
  installed: boolean;
  installPath: string;
  dataPath: string;
  version: OrcaVersionInfo;
  state: ServerState;
  pid: number | null;
  startedAt: number | null;
  uptimeSec: number;
  lastError: string | null;
  config: OrcaConfig;
  appUrl: string;
  defaultPairingAddress: string;
  ready: OrcaReadyPayload | null;
  tunnel: {
    state: TunnelState;
    url: string | null;
    registered: boolean;
    error: string | null;
    pid: number | null;
    external?: boolean;
  };
  logCount: number;
  latestSeq: number;
}

export interface OrcaLogEntry {
  seq: number;
  ts: string;
  stream: 'stdout' | 'stderr' | 'system';
  message: string;
}

export interface CliResult {
  ok: boolean;
  command: string;
  durationMs: number;
  stdout: string;
  stderr: string;
  parsed?: unknown;
  error?: string;
  exitCode?: number | string | null;
}

export interface RemoteEnvironment {
  id?: string;
  name?: string;
  endpoint?: string;
  url?: string;
  status?: string;
  [key: string]: unknown;
}
