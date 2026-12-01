import { PrismaClient, MiningSession } from '@prisma/client';
import { spawn, ChildProcess, SpawnOptions } from 'child_process';
import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

export interface MinerConfig {
  executable: string;
  coin?: string;
  algorithm: string;
  pool: string;
  port: number;
  wallet: string;
  password?: string;
  threads: number;
  cpuPriority?: number;
  apiPort?: number;
  apiToken?: string;
  extraArgs?: string[];
}

export async function resolveXmrigExecutable(preferredPath?: string): Promise<string> {
  const candidates = [
    preferredPath,
    process.env.XMRIG_PATH,
    '/opt/homebrew/bin/xmrig',
    '/usr/local/bin/xmrig',
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    try {
      await fs.access(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // Try next candidate
    }
  }

  return preferredPath || process.env.XMRIG_PATH || '/opt/homebrew/bin/xmrig';
}

const UNMINEABLE_COIN_PREFIX: Record<string, string> = {
  bitcoin: 'BTC',
  litecoin: 'LTC',
  dogecoin: 'DOGE',
  solana: 'SOL',
};

export function formatPoolWallet(coin: string | undefined, pool: string, wallet: string): string {
  const prefix = coin ? UNMINEABLE_COIN_PREFIX[coin] : undefined;
  if ((prefix || pool.includes('unmineable.com')) && !/^[A-Z]+:/.test(wallet)) {
    const symbol = prefix || 'BTC';
    const worker = os.hostname().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'mac';
    return `${symbol}:${wallet}.${worker}`;
  }
  return wallet;
}

export function normalizeXmrigAlgorithm(algorithm: string): string {
  const lower = algorithm.toLowerCase();
  if (lower.includes('randomx')) {
    return 'rx/0';
  }
  return algorithm;
}

export function buildXmrigArgs(config: MinerConfig): string[] {
  const algo = normalizeXmrigAlgorithm(config.algorithm);
  const user = formatPoolWallet(config.coin, config.pool, config.wallet);

  const args: string[] = [
    '-a', algo,
    '-o', `${config.pool}:${config.port}`,
    '-u', user,
    '-t', config.threads.toString(),
  ];

  if (config.password) {
    args.push('-p', config.password);
  }

  if (config.cpuPriority !== undefined) {
    args.push('--cpu-priority', config.cpuPriority.toString());
  }

  if (config.apiPort) {
    args.push('--http-host', '127.0.0.1');
    args.push('--http-port', config.apiPort.toString());
    if (config.apiToken) {
      args.push('--http-access-token', config.apiToken);
    } else {
      args.push('--http-no-restricted');
    }
  }

  if (config.extraArgs) {
    args.push(...config.extraArgs);
  }

  return args;
}

export interface MinerStatus {
  running: boolean;
  pid?: number;
  uptime?: number;
  hashrate?: number;
  acceptedShares?: number;
  rejectedShares?: number;
  error?: string;
}

export class ProcessManager extends EventEmitter {
  private prisma: PrismaClient;
  private processes: Map<string, { process: ChildProcess; sessionId: string; config: MinerConfig; startTime: number }> = new Map();

  constructor(prisma: PrismaClient) {
    super();
    this.prisma = prisma;
  }

  async startMining(sessionId: string, config: MinerConfig): Promise<{ success: boolean; error?: string }> {
    const existing = this.processes.get(sessionId);
    if (existing) {
      return { success: false, error: 'Mining session already running' };
    }

    const session = await this.prisma.miningSession.findUnique({ where: { id: sessionId } });
    if (!session) {
      return { success: false, error: 'Session not found' };
    }

    try {
      await this.validateExecutable(config.executable);

      const args = this.buildArgs(config);
      const options: SpawnOptions = {
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env },
      };

      const childProcess = spawn(config.executable, args, options);

      this.processes.set(sessionId, {
        process: childProcess,
        sessionId,
        config,
        startTime: Date.now(),
      });

      childProcess.stdout?.on('data', (data) => {
        this.handleOutput(sessionId, data.toString(), 'stdout');
      });

      childProcess.stderr?.on('data', (data) => {
        this.handleOutput(sessionId, data.toString(), 'stderr');
      });

      childProcess.on('exit', (code, signal) => {
        this.handleExit(sessionId, code, signal);
      });

      childProcess.on('error', (error) => {
        this.handleError(sessionId, error);
      });

      await this.prisma.miningSession.update({
        where: { id: sessionId },
        data: { status: 'ACTIVE' },
      });

      await this.log(
        sessionId,
        'INFO',
        `Started ${config.coin || config.algorithm} mining on ${config.pool}:${config.port} (${config.threads} threads)`
      );

      return { success: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      await this.log(sessionId, 'ERROR', `Failed to start mining: ${message}`);
      return { success: false, error: message };
    }
  }

  async stopMining(sessionId: string): Promise<{ success: boolean; error?: string }> {
    const entry = this.processes.get(sessionId);
    if (!entry) {
      return { success: false, error: 'No mining process found for session' };
    }

    try {
      const { process, startTime } = entry;
      const uptime = Date.now() - startTime;

      process.kill('SIGTERM');

      await new Promise<void>((resolve) => {
        const timeout = setTimeout(() => {
          process.kill('SIGKILL');
          resolve();
        }, 10000);

        process.on('exit', () => {
          clearTimeout(timeout);
          resolve();
        });
      });

      this.processes.delete(sessionId);

      await this.prisma.miningSession.update({
        where: { id: sessionId },
        data: {
          status: 'STOPPED',
          stoppedAt: new Date(),
        },
      });

      await this.log(sessionId, 'INFO', `Mining stopped after ${Math.round(uptime / 1000)}s`);

      return { success: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      await this.log(sessionId, 'ERROR', `Failed to stop mining: ${message}`);
      return { success: false, error: message };
    }
  }

  async stopAll(): Promise<void> {
    const sessionIds = Array.from(this.processes.keys());
    await Promise.all(sessionIds.map((id) => this.stopMining(id)));
  }

  getStatus(sessionId: string): MinerStatus {
    const entry = this.processes.get(sessionId);
    if (!entry) {
      return { running: false };
    }

    return {
      running: true,
      pid: entry.process.pid,
      uptime: Date.now() - entry.startTime,
    };
  }

  getAllStatuses(): Map<string, MinerStatus> {
    const statuses = new Map<string, MinerStatus>();
    for (const [sessionId] of this.processes) {
      statuses.set(sessionId, this.getStatus(sessionId));
    }
    return statuses;
  }

  private buildArgs(config: MinerConfig): string[] {
    return buildXmrigArgs(config);
  }

  private async validateExecutable(executable: string): Promise<void> {
    try {
      await fs.access(executable, fs.constants.X_OK);
    } catch {
      throw new Error(`Miner executable not found or not executable: ${executable}`);
    }
  }

  private stripAnsi(text: string): string {
    return text.replace(/\x1B\[[0-9;]*[mGKHF]/g, '').trim();
  }

  private isMiningCryptoLog(line: string): boolean {
    if (!line || line.startsWith('*')) return false;
    const lower = line.toLowerCase();
    const miningKeywords = [
      'speed',
      'h/s',
      'accepted',
      'rejected',
      'new job',
      'diff ',
      'use pool',
      'rx/0',
      'randomx',
      'share',
      'net ',
      'miner ',
      'connect',
      'error',
      'failed',
      'timeout',
      'paused',
      'resumed',
    ];
    return miningKeywords.some((kw) => lower.includes(kw));
  }

  private detectLogLevel(line: string, stream: 'stdout' | 'stderr'): LogLevel {
    const lower = line.toLowerCase();
    if (stream === 'stderr' || lower.includes('error') || lower.includes('failed') || lower.includes('rejected')) {
      return 'ERROR';
    }
    if (lower.includes('warn') || lower.includes('timeout') || lower.includes('disconnect')) {
      return 'WARN';
    }
    return 'INFO';
  }

  private handleOutput(sessionId: string, data: string, stream: 'stdout' | 'stderr'): void {
    const lines = data.split('\n').map((l) => this.stripAnsi(l)).filter(Boolean);
    for (const line of lines) {
      if (!this.isMiningCryptoLog(line)) continue;
      const level = this.detectLogLevel(line, stream);
      this.emit('log', { sessionId, level, message: line });
    }
  }

  private async handleExit(sessionId: string, code: number | null, signal: NodeJS.Signals | null): Promise<void> {
    this.processes.delete(sessionId);

    await this.prisma.miningSession.update({
      where: { id: sessionId },
      data: {
        status: code === 0 ? 'COMPLETED' : 'ERROR',
        stoppedAt: new Date(),
      },
    }).catch(() => {});

    await this.log(sessionId, 'INFO', `Process exited with code ${code}, signal ${signal}`);
    this.emit('exit', { sessionId, code, signal });
  }

  private async handleError(sessionId: string, error: Error): Promise<void> {
    await this.log(sessionId, 'ERROR', `Process error: ${error.message}`);
    this.emit('error', { sessionId, error: error.message });
  }

  private async log(sessionId: string, level: LogLevel, message: string): Promise<void> {
    await this.prisma.miningLog.create({
      data: { sessionId, level, message },
    }).catch(() => {});
    this.emit('log', { sessionId, level, message });
  }
}