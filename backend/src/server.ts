import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server } from 'socket.io';
import dotenv from 'dotenv';

import { hardwareRoutes } from './routes/hardware.js';
import { coinRoutes } from './routes/coins.js';
import { miningRoutes } from './routes/mining.js';
import { rewardRoutes } from './routes/rewards.js';
import { aiRoutes } from './routes/ai.js';
import { settingsRoutes } from './routes/settings.js';
import { MiningMonitor } from './mining/monitor.js';
import { ProcessManager } from './mining/process-manager.js';
import { PrismaClient } from '@prisma/client';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    methods: ['GET', 'POST'],
  },
});

const prisma = new PrismaClient();
const processManager = new ProcessManager(prisma);
const miningMonitor = new MiningMonitor(processManager, io, prisma);

io.on('connection', (socket) => {
  socket.on('join', (room: string) => {
    if (typeof room === 'string' && room.startsWith('mining-')) {
      socket.join(room);
    }
  });
  socket.on('leave', (room: string) => {
    if (typeof room === 'string' && room.startsWith('mining-')) {
      socket.leave(room);
    }
  });
});

app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  req.prisma = prisma;
  req.io = io;
  req.processManager = processManager;
  req.miningMonitor = miningMonitor;
  next();
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/system', hardwareRoutes);
app.use('/api/coins', coinRoutes);
app.use('/api/mining', miningRoutes);
app.use('/api/rewards', rewardRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/settings', settingsRoutes);

app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err);
  res.status(500).json({ error: 'Internal server error', message: err.message });
});

const PORT = process.env.PORT || 3001;

httpServer.listen(PORT, async () => {
  console.log(`CryptoPilot AI Backend running on port ${PORT}`);
  try {
    const openaiSetting = await prisma.appSettings.findUnique({ where: { key: 'openaiApiKey' } });
    if (openaiSetting?.value && !process.env.OPENAI_API_KEY) {
      process.env.OPENAI_API_KEY = openaiSetting.value;
    }
  } catch {
    // Ignore if DB is not initialized yet
  }
  miningMonitor.start();
});

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down gracefully...`);
  await processManager.stopAll();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

export { app, io, prisma, processManager, miningMonitor };