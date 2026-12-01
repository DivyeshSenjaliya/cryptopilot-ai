import { Router, Request, Response as ExpressResponse } from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import fetch, { Response as FetchResponse } from 'node-fetch';
import Decimal from 'decimal.js';

const router = Router();

const syncSchema = z.object({
  coin: z.string(),
  walletAddress: z.string(),
  poolUrl: z.string().url().optional(),
});

async function fetchWithTimeout(url: string, timeoutMs = 10000): Promise<FetchResponse | null> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);
    return response;
  } catch {
    return null;
  }
}

async function fetchMoneroOceanStats(wallet: string): Promise<{ pending: string; paid: string; payouts: Array<{ amount: number; txid: string; timestamp: number }> } | null> {
  const response = await fetchWithTimeout(`https://api.moneroocean.stream/miner/${encodeURIComponent(wallet)}/stats`);
  if (!response?.ok) return null;
  const data = await response.json() as any;
  const pending = new Decimal(data.amtDue || 0).div(1e12).toFixed(12);
  const paid = new Decimal(data.amtPaid || 0).div(1e12).toFixed(12);
  return {
    pending,
    paid,
    payouts: data.payouts || [],
  };
}

async function fetchSupportXmrStats(wallet: string): Promise<{ pending: number; paid: number; payouts: Array<{ amount: number; txid: string; timestamp: number }> } | null> {
  const response = await fetchWithTimeout(`https://supportxmr.com/api/miner/${wallet}/stats`);
  if (!response?.ok) return null;
  const data = await response.json() as any;
  return {
    pending: data.amtDue || 0,
    paid: data.amtPaid || 0,
    payouts: data.payouts || [],
  };
}

const UNMINEABLE_SYMBOLS: Record<string, string> = {
  bitcoin: 'BTC',
  litecoin: 'LTC',
  dogecoin: 'DOGE',
  solana: 'SOL',
};

async function fetchUnmineableStats(coinSymbol: string, wallet: string): Promise<{ pending: string; paid: string; payouts: Array<{ amount: number; txid: string; timestamp: number }> } | null> {
  const response = await fetchWithTimeout(`https://api.unmineable.com/v4/address/${encodeURIComponent(wallet)}?coin=${encodeURIComponent(coinSymbol)}`);
  if (!response?.ok) return null;
  const json = await response.json() as any;
  const data = json?.data;
  if (!data) return null;
  return {
    pending: new Decimal(data.balance || '0').toFixed(8),
    paid: new Decimal(data.total_paid || '0').toFixed(8),
    payouts: [],
  };
}

async function fetchPoolStats(coin: string, wallet: string, poolUrl?: string): Promise<{ pending: string; paid: string; payouts: Array<{ amount: string; txid: string; paidAt: Date }> }> {
  let result: { pending: number | string; paid: number | string; payouts: Array<{ amount: number; txid: string; timestamp: number }> } | null = null;

  const unmineableSymbol = UNMINEABLE_SYMBOLS[coin];
  if (unmineableSymbol) {
    result = await fetchUnmineableStats(unmineableSymbol, wallet);
  }

  if (!result && poolUrl) {
    const response = await fetchWithTimeout(`${poolUrl}/api/miner/${wallet}/stats`);
    if (response?.ok) {
      const data = await response.json() as any;
      result = {
        pending: data.pending || data.amtDue || 0,
        paid: data.paid || data.amtPaid || 0,
        payouts: data.payouts || [],
      };
    }
  }

  if (!result && coin === 'monero') {
    result = await fetchMoneroOceanStats(wallet);
  }

  if (!result && coin === 'monero') {
    result = await fetchSupportXmrStats(wallet);
  }

  return {
    pending: typeof result?.pending === 'string' ? result.pending : new Decimal(result?.pending || 0).toFixed(8),
    paid: typeof result?.paid === 'string' ? result.paid : new Decimal(result?.paid || 0).toFixed(8),
    payouts: (result?.payouts || []).map(p => ({
      amount: new Decimal(p.amount).toString(),
      txid: p.txid || '',
      paidAt: new Date(p.timestamp * 1000),
    })),
  };
}

router.get('/balance', async (req: Request, res: ExpressResponse) => {
  try {
    const { coin, walletAddress } = req.query;
    const prisma = req.prisma as PrismaClient;

    if (!coin || !walletAddress) {
      return res.status(400).json({ success: false, error: 'coin and walletAddress required' });
    }

    const balance = await prisma.poolBalance.findUnique({
      where: { coin_walletAddress: { coin: coin as string, walletAddress: walletAddress as string } },
    });

    if (!balance) {
      return res.json({
        success: true,
        data: {
          coin,
          walletAddress,
          pendingBalance: '0',
          totalPaid: '0',
          lastSyncedAt: null,
          source: 'database',
          syncedAt: new Date().toISOString(),
        },
      });
    }

    res.json({
      success: true,
      data: {
        ...balance,
        pendingBalance: balance.pendingBalance.toString(),
        totalPaid: balance.totalPaid.toString(),
        source: 'database',
        syncedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error('Balance error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get balance',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.get('/payouts', async (req: Request, res: ExpressResponse) => {
  try {
    const { coin, walletAddress } = req.query;
    const prisma = req.prisma as PrismaClient;

    if (!coin || !walletAddress) {
      return res.status(400).json({ success: false, error: 'coin and walletAddress required' });
    }

    const balance = await prisma.poolBalance.findUnique({
      where: { coin_walletAddress: { coin: coin as string, walletAddress: walletAddress as string } },
      include: { payouts: { orderBy: { paidAt: 'desc' }, take: 100 } },
    });

    if (!balance) {
      return res.json({ success: true, data: [] });
    }

    res.json({
      success: true,
      data: balance.payouts.map(p => ({
        ...p,
        amount: p.amount.toString(),
      })),
    });
  } catch (error) {
    console.error('Payouts error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get payouts',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.post('/sync', async (req: Request, res: ExpressResponse) => {
  try {
    const input = syncSchema.parse(req.body);
    const prisma = req.prisma as PrismaClient;

    const { pending, paid, payouts } = await fetchPoolStats(input.coin, input.walletAddress, input.poolUrl);

    const balance = await prisma.poolBalance.upsert({
      where: { coin_walletAddress: { coin: input.coin, walletAddress: input.walletAddress } },
      update: {
        pendingBalance: pending,
        totalPaid: paid,
        lastSyncedAt: new Date(),
      },
      create: {
        coin: input.coin,
        walletAddress: input.walletAddress,
        pendingBalance: pending,
        totalPaid: paid,
        lastSyncedAt: new Date(),
      },
    });

    for (const payout of payouts) {
      if (payout.txid) {
        await prisma.payout.upsert({
          where: { id: `${input.coin}-${payout.txid}` },
          update: {},
          create: {
            id: `${input.coin}-${payout.txid}`,
            coin: input.coin,
            amount: payout.amount,
            transactionId: payout.txid,
            paidAt: payout.paidAt,
            poolBalanceId: balance.id,
          },
        }).catch(() => {});
      }
    }

    res.json({
      success: true,
      data: {
        coin: input.coin,
        walletAddress: input.walletAddress,
        pendingBalance: pending,
        totalPaid: paid,
        lastSyncedAt: balance.lastSyncedAt.toISOString(),
        payoutsSynced: payouts.length,
        source: 'pool_api',
      },
    });
  } catch (error) {
    console.error('Sync error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to sync rewards',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export { router as rewardRoutes };