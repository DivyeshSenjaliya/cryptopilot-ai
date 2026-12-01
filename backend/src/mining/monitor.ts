import { Server } from 'socket.io';
import { ProcessManager } from './process-manager.js';
import { PrismaClient, MiningSession } from '@prisma/client';
import fetch from 'node-fetch';

export interface MinerStats {
  hashrate: number;
  acceptedShares: number;
  rejectedShares: number;
  threads: Array<{
    id: number;
    hashrate: number;
    affinity: number;
  }>;
  uptime: number;
  version: string;
}

export interface XMRigApiResponse {
  hashrate: {
    total: number[];
    threads: number[][];
  };
  connection: {
    pool: string;
    port: number;
    user: string;
    status: string;
  };
  results: {
    accepted: number;
    rejected: number;
    diff_current: number;
  };
  uptime: number;
  version: string;
}

export class MiningMonitor {
  private processManager: ProcessManager;
  private io: Server;
  private prisma: PrismaClient;
  private intervals: Map<string, NodeJS.Timeout> = new Map();
  private sessionApis: Map<string, { url: string; token: string }> = new Map();

  constructor(processManager: ProcessManager, io: Server, prisma?: PrismaClient) {
    this.processManager = processManager;
    this.io = io;
    this.prisma = prisma || new PrismaClient();
  }

  start(): void {
    this.processManager.on('log', this.handleLog.bind(this));
    this.processManager.on('exit', this.handleExit.bind(this));
    this.processManager.on('error', this.handleError.bind(this));

    setInterval(() => this.pollAllMiners(), 3000);
  }

  registerSession(sessionId: string, apiPort: number, apiToken: string): void {
    this.sessionApis.set(sessionId, {
      url: `http://127.0.0.1:${apiPort}`,
      token: apiToken,
    });
  }

  unregisterSession(sessionId: string): void {
    this.sessionApis.delete(sessionId);
    const interval = this.intervals.get(sessionId);
    if (interval) {
      clearInterval(interval);
      this.intervals.delete(sessionId);
    }
  }

  private async pollAllMiners(): Promise<void> {
    for (const [sessionId, api] of this.sessionApis) {
      if (!this.processManager.getStatus(sessionId).running) {
        this.unregisterSession(sessionId);
        continue;
      }
      await this.pollMiner(sessionId, api.url, api.token);
    }
  }

  private async pollMiner(sessionId: string, apiUrl: string, apiToken: string): Promise<void> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const headers: Record<string, string> = {};
      const token = apiToken || process.env.XMRIG_API_TOKEN;
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch(`${apiUrl}/2/summary`, {
        signal: controller.signal,
        headers,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`API returned ${response.status}`);
      }

      const data = await response.json() as XMRigApiResponse;
      await this.processStats(sessionId, data);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.debug(`Failed to poll miner ${sessionId} (${apiUrl}): ${msg}`);
    }
  }

  private async processStats(sessionId: string, data: XMRigApiResponse): Promise<void> {
    const hashrate = data.hashrate.total[0] || 0;
    const acceptedShares = data.results.accepted || 0;
    const rejectedShares = data.results.rejected || 0;
    const uptime = data.uptime || 0;

    const snapshot = await this.prisma.miningSnapshot.create({
      data: {
        sessionId,
        hashrate,
        acceptedShares,
        rejectedShares,
        cpuUsage: undefined,
        gpuUsage: undefined,
        temperature: undefined,
      },
    });

    this.io.to(`mining-${sessionId}`).emit('stats', {
      hashrate,
      acceptedShares,
      rejectedShares,
      uptime,
      timestamp: new Date().toISOString(),
    });

    const session = await this.prisma.miningSession.findUnique({ where: { id: sessionId } });
    if (session) {
      this.io.to(`mining-${sessionId}`).emit('status', {
        coin: session.coin,
        algorithm: session.algorithm,
        pool: session.pool,
        running: true,
      });
    }
  }

  private handleLog(event: { sessionId: string; level: string; message: string }): void {
    this.io.to(`mining-${event.sessionId}`).emit('log', {
      level: event.level,
      message: event.message,
      timestamp: new Date().toISOString(),
    });
  }

  private handleExit(event: { sessionId: string; code: number | null; signal: NodeJS.Signals | null }): void {
    this.unregisterSession(event.sessionId);
    this.io.to(`mining-${event.sessionId}`).emit('stopped', {
      code: event.code,
      signal: event.signal,
      timestamp: new Date().toISOString(),
    });
  }

  private handleError(event: { sessionId: string; error: string }): void {
    this.io.to(`mining-${event.sessionId}`).emit('error', {
      error: event.error,
      timestamp: new Date().toISOString(),
    });
  }

  async getLatestStats(sessionId: string) {
    const snapshot = await this.prisma.miningSnapshot.findFirst({
      where: { sessionId },
      orderBy: { recordedAt: 'desc' },
    });
    return snapshot;
  }

  async getSessionStats(sessionId: string, limit = 100) {
    return this.prisma.miningSnapshot.findMany({
      where: { sessionId },
      orderBy: { recordedAt: 'desc' },
      take: limit,
    });
  }
}