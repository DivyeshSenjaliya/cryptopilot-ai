import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';

const router = Router();

const settingsSchema = z.object({
  key: z.string(),
  value: z.string(),
});

const DEFAULT_SETTINGS = {
  walletAddress: '',
  wallet_litecoin: '',
  wallet_dogecoin: '',
  wallet_solana: '',
  wallet_bitcoin: '',
  wallet_monero: '',
  miningPoolUrl: 'rx.unmineable.com',
  miningPoolPort: '3333',
  electricityCostKwh: '0.12',
  fiatCurrency: 'USD',
  cpuThreadLimit: '50',
  temperatureLimit: '80',
  xmrigPath: '/opt/homebrew/bin/xmrig',
  xmrigApiPort: '3002',
  xmrigApiToken: '',
  openaiApiKey: '',
};

router.get('/', async (req: Request, res: Response) => {
  try {
    const prisma = req.prisma as PrismaClient;
    const settings = await prisma.appSettings.findMany();

    const settingsMap = new Map(settings.map(s => [s.key, s.value]));
    const result = { ...DEFAULT_SETTINGS };
    for (const [key, value] of settingsMap) {
      result[key as keyof typeof result] = value;
    }

    if (result.openaiApiKey) {
      result.openaiApiKey = '***configured***';
    }
    if (result.xmrigApiToken) {
      result.xmrigApiToken = '***configured***';
    }

    res.json({ success: true, data: result });
  } catch (error) {
    console.error('Settings get error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get settings',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.put('/', async (req: Request, res: Response) => {
  try {
    const input = settingsSchema.parse(req.body);
    const prisma = req.prisma as PrismaClient;

    if (input.value === '***configured***') {
      return res.json({ success: true, data: { key: input.key, updated: false } });
    }

    await prisma.appSettings.upsert({
      where: { key: input.key },
      update: { value: input.value },
      create: { key: input.key, value: input.value },
    });

    if (input.key === 'openaiApiKey' && input.value) {
      process.env.OPENAI_API_KEY = input.value;
    }

    res.json({ success: true, data: { key: input.key, updated: true } });
  } catch (error) {
    console.error('Settings put error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update setting',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.post('/bulk', async (req: Request, res: Response) => {
  try {
    const settings = z.record(z.string()).parse(req.body);
    const prisma = req.prisma as PrismaClient;

    for (const [key, value] of Object.entries(settings)) {
      if (value === '***configured***') {
        continue;
      }

      await prisma.appSettings.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      });

      if (key === 'openaiApiKey' && value) {
        process.env.OPENAI_API_KEY = value;
      }
    }

    res.json({ success: true, data: { updated: Object.keys(settings).length } });
  } catch (error) {
    console.error('Settings bulk error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update settings',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export { router as settingsRoutes };