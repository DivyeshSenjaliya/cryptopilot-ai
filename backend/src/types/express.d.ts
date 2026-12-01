import { PrismaClient } from '@prisma/client';
import { Server as SocketIOServer } from 'socket.io';
import { ProcessManager } from '../mining/process-manager.js';
import { MiningMonitor } from '../mining/monitor.js';

declare global {
  namespace Express {
    interface Request {
      prisma: PrismaClient;
      io: SocketIOServer;
      processManager: ProcessManager;
      miningMonitor: MiningMonitor;
    }
  }
}

export {};