import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import * as net from 'net';
import { PrismaClient } from '@prisma/client';
import {
  ProcessManager,
  MinerConfig,
  buildXmrigArgs,
  resolveXmrigExecutable,
} from '../mining/process-manager.js';
import { MiningMonitor } from '../mining/monitor.js';

const router = Router();

const configPreviewSchema = z.object({
  coin: z.string(),
  algorithm: z.string(),
  miner: z.string(),
  pool: z.string(),
  port: z.number(),
  wallet: z.string(),
  password: z.string().optional(),
  threads: z.number().int().positive(),
  cpuPriority: z.number().int().min(0).max(5).optional(),
  apiPort: z.number().int().optional(),
  apiToken: z.string().optional(),
  extraArgs: z.array(z.string().refine(
    arg => !arg.toLowerCase().includes('opencl') && !arg.toLowerCase().includes('cuda'),
    'GPU flags are disabled (CPU-only mode)'
  )).optional(),
});

const startMiningSchema = z.object({
  sessionId: z.string().uuid(),
});

function resolveSafeApiPort(port?: number): number {
  if (!port || port === 3000 || port === 3001) {
    return 3002;
  }
  return port;
}

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, '127.0.0.1');
  });
}

async function findAvailableApiPort(startPort = 3002): Promise<number> {
  let port = resolveSafeApiPort(startPort);
  for (let i = 0; i < 50; i++) {
    if (await isPortFree(port)) {
      return port;
    }
    port++;
  }
  return port;
}
function isValidBtcAddress(address: string): boolean {
  return /^(1[a-km-zA-HJ-NP-Z1-9]{25,34}|3[a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[a-zA-HJ-NP-Z0-9]{25,62})$/.test(address.trim());
}

router.post('/config/preview', async (req: Request, res: Response) => {
  try {
    const config = configPreviewSchema.parse(req.body);
    if (config.coin === 'bitcoin' && !isValidBtcAddress(config.wallet)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid Bitcoin wallet address format (expected 1..., 3..., or bc1...)',
      });
    }

    const prisma = req.prisma as PrismaClient;
    const xmrigSetting = await prisma.appSettings.findUnique({ where: { key: 'xmrigPath' } }).catch(() => null);
    const executable = await resolveXmrigExecutable(xmrigSetting?.value);

    const minerConfig: MinerConfig = {
      ...config,
      executable,
      apiPort: resolveSafeApiPort(config.apiPort),
      apiToken: config.apiToken || process.env.XMRIG_API_TOKEN || 'cryptopilot-local',
    };

    const args = buildXmrigArgs(minerConfig);
    const estimatedHashrate = config.threads * 800;

    res.json({
      success: true,
      data: {
        executable,
        args,
        command: `${executable} ${args.join(' ')}`,
        estimatedHashrate,
        config: minerConfig,
      },
    });
  } catch (error) {
    console.error('Config preview error:', error);
    res.status(400).json({
      success: false,
      error: 'Invalid configuration',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.post('/config/approve', async (req: Request, res: Response) => {
  try {
    const config = configPreviewSchema.parse(req.body);
    if (config.coin === 'bitcoin' && !isValidBtcAddress(config.wallet)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid Bitcoin wallet address format (expected 1..., 3..., or bc1...)',
      });
    }

    const prisma = req.prisma as PrismaClient;
    const xmrigSetting = await prisma.appSettings.findUnique({ where: { key: 'xmrigPath' } }).catch(() => null);
    const executable = await resolveXmrigExecutable(xmrigSetting?.value);

    const minerConfig: MinerConfig = {
      ...config,
      executable,
      apiPort: resolveSafeApiPort(config.apiPort),
      apiToken: config.apiToken || process.env.XMRIG_API_TOKEN || 'cryptopilot-local',
    };

    const session = await prisma.miningSession.create({
      data: {
        coin: config.coin,
        algorithm: config.algorithm,
        miner: config.miner,
        pool: `${config.pool}:${config.port}`,
        walletAddress: config.wallet,
        config: JSON.stringify(minerConfig),
        status: 'APPROVED',
      },
    });

    res.json({
      success: true,
      data: {
        sessionId: session.id,
        message: 'Configuration approved. Ready to start mining.',
      },
    });
  } catch (error) {
    console.error('Config approve error:', error);
    res.status(400).json({
      success: false,
      error: 'Failed to approve configuration',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.post('/start', async (req: Request, res: Response) => {
  try {
    const { sessionId } = startMiningSchema.parse(req.body);
    const prisma = req.prisma as PrismaClient;
    const processManager = req.processManager as ProcessManager;
    const miningMonitor = req.miningMonitor as MiningMonitor;

    const session = await prisma.miningSession.findUnique({ where: { id: sessionId } });
    if (!session) {
      return res.status(404).json({ success: false, error: 'Session not found' });
    }

    if (session.status === 'ACTIVE' && processManager.getStatus(sessionId).running) {
      return res.status(400).json({ success: false, error: 'Session already running' });
    }

    const parsedConfig = JSON.parse(session.config) as Partial<MinerConfig>;
    const executable = await resolveXmrigExecutable(parsedConfig.executable);
    const config: MinerConfig = {
      ...parsedConfig,
      executable,
      coin: parsedConfig.coin || session.coin,
      algorithm: parsedConfig.algorithm || session.algorithm,
      pool: parsedConfig.pool || session.pool.split(':')[0],
      port: parsedConfig.port || parseInt(session.pool.split(':')[1] || '3333', 10),
      wallet: parsedConfig.wallet || session.walletAddress,
      threads: parsedConfig.threads || 4,
      apiPort: await findAvailableApiPort(parsedConfig.apiPort),
      apiToken: parsedConfig.apiToken || process.env.XMRIG_API_TOKEN || randomUUID(),
    };

    const result = await processManager.startMining(sessionId, config);

    if (!result.success) {
      await prisma.miningSession.update({
        where: { id: sessionId },
        data: { status: 'ERROR' },
      });
      return res.status(500).json({ success: false, error: result.error });
    }

    if (config.apiPort) {
      miningMonitor.registerSession(sessionId, config.apiPort, config.apiToken || '');
    }

    res.json({ success: true, data: { sessionId, message: 'Mining started' } });
  } catch (error) {
    console.error('Start mining error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to start mining',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.post('/stop', async (req: Request, res: Response) => {
  try {
    const { sessionId } = startMiningSchema.parse(req.body);
    const processManager = req.processManager as ProcessManager;
    const miningMonitor = req.miningMonitor as MiningMonitor;

    const result = await processManager.stopMining(sessionId);
    miningMonitor.unregisterSession(sessionId);

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error });
    }

    res.json({ success: true, data: { message: 'Mining stopped' } });
  } catch (error) {
    console.error('Stop mining error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to stop mining',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.get('/status', async (req: Request, res: Response) => {
  try {
    const { sessionId } = req.query;
    const processManager = req.processManager as ProcessManager;
    const prisma = req.prisma as PrismaClient;

    if (sessionId) {
      const status = processManager.getStatus(sessionId as string);
      const session = await prisma.miningSession.findUnique({ where: { id: sessionId as string } });
      return res.json({ success: true, data: { ...status, session } });
    }

    const statuses = processManager.getAllStatuses();
    const sessions = await prisma.miningSession.findMany({
      where: { status: { in: ['ACTIVE', 'APPROVED', 'STOPPED'] } },
      orderBy: { startedAt: 'desc' },
      take: 10,
    });

    res.json({
      success: true,
      data: sessions.map(s => {
        let parsedConfig: Record<string, unknown> = {};
        try {
          parsedConfig = JSON.parse(s.config);
        } catch {
          // Ignore malformed JSON
        }
        return {
          ...s,
          config: parsedConfig,
          processStatus: statuses.get(s.id) || { running: false },
        };
      }),
    });
  } catch (error) {
    console.error('Status error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get status',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.get('/stats', async (req: Request, res: Response) => {
  try {
    const { sessionId } = req.query;
    const miningMonitor = req.miningMonitor as MiningMonitor;

    if (!sessionId) {
      return res.status(400).json({ success: false, error: 'sessionId required' });
    }

    const stats = await miningMonitor.getLatestStats(sessionId as string);
    const history = await miningMonitor.getSessionStats(sessionId as string, 50);

    res.json({ success: true, data: { current: stats, history } });
  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get stats',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.get('/logs', async (req: Request, res: Response) => {
  try {
    const { sessionId, limit = '100' } = req.query;
    const prisma = req.prisma as PrismaClient;

    if (!sessionId) {
      return res.status(400).json({ success: false, error: 'sessionId required' });
    }

    const logs = await prisma.miningLog.findMany({
      where: { sessionId: sessionId as string },
      orderBy: { createdAt: 'desc' },
      take: parseInt(limit as string),
    });

    res.json({ success: true, data: logs.reverse() });
  } catch (error) {
    console.error('Logs error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get logs',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export { router as miningRoutes };