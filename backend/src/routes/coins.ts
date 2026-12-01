import { Router, Request, Response } from 'express';
import { z } from 'zod';
import fetch from 'node-fetch';
import Decimal from 'decimal.js';

const router = Router();

const SUPPORTED_COINS = [
  {
    id: 'litecoin',
    symbol: 'LTC',
    name: 'Litecoin (RandomX Payout)',
    algorithm: 'RandomX',
    defaultPool: 'rx.unmineable.com',
    defaultPort: 3333,
    networkHashrate: 2_500_000_000,
    blockReward: 0.6,
    blockTime: 120,
    priceUsd: 90,
    poolFee: 0.01,
  },
  {
    id: 'dogecoin',
    symbol: 'DOGE',
    name: 'Dogecoin (RandomX Payout)',
    algorithm: 'RandomX',
    defaultPool: 'rx.unmineable.com',
    defaultPort: 3333,
    networkHashrate: 2_500_000_000,
    blockReward: 0.6,
    blockTime: 120,
    priceUsd: 0.35,
    poolFee: 0.01,
  },
  {
    id: 'solana',
    symbol: 'SOL',
    name: 'Solana (RandomX Payout)',
    algorithm: 'RandomX',
    defaultPool: 'rx.unmineable.com',
    defaultPort: 3333,
    networkHashrate: 2_500_000_000,
    blockReward: 0.6,
    blockTime: 120,
    priceUsd: 200,
    poolFee: 0.01,
  },
  {
    id: 'bitcoin',
    symbol: 'BTC',
    name: 'Bitcoin (RandomX Payout)',
    algorithm: 'RandomX',
    defaultPool: 'rx.unmineable.com',
    defaultPort: 3333,
    networkHashrate: 2_500_000_000,
    blockReward: 0.6,
    blockTime: 120,
    priceUsd: 95000,
    poolFee: 0.01,
  },
  {
    id: 'monero',
    symbol: 'XMR',
    name: 'Monero',
    algorithm: 'RandomX',
    defaultPool: 'gulf.moneroocean.stream',
    defaultPort: 10001,
    networkHashrate: 2_500_000_000,
    blockReward: 0.6,
    blockTime: 120,
    priceUsd: 160,
    poolFee: 0.01,
  },
  {
    id: 'wownero',
    symbol: 'WOW',
    name: 'Wownero',
    algorithm: 'RandomX',
    defaultPool: 'gulf.moneroocean.stream',
    defaultPort: 10001,
    networkHashrate: 50_000_000,
    blockReward: 100,
    blockTime: 300,
    priceUsd: 0.08,
    poolFee: 0.01,
  },
  {
    id: 'graft',
    symbol: 'GRFT',
    name: 'Graft',
    algorithm: 'RandomX',
    defaultPool: 'gulf.moneroocean.stream',
    defaultPort: 10001,
    networkHashrate: 10_000_000,
    blockReward: 50,
    blockTime: 120,
    priceUsd: 0.005,
    poolFee: 0.01,
  },
];

async function fetchCoinGeckoPrices(coinIds: string[]): Promise<Record<string, number>> {
  try {
    const ids = coinIds.map(id => id.toLowerCase()).join(',');
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    const response = await fetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd`,
      { signal: controller.signal }
    );

    clearTimeout(timeoutId);

    if (!response.ok) throw new Error('Failed to fetch prices');
    const data = await response.json() as Record<string, { usd?: number }>;
    const prices: Record<string, number> = {};
    for (const [id, value] of Object.entries(data)) {
      if (typeof value?.usd === 'number') {
        prices[id.toLowerCase()] = value.usd;
      }
    }
    return prices;
  } catch {
    return {};
  }
}

router.get('/supported', async (req: Request, res: Response) => {
  try {
    const coinIds = SUPPORTED_COINS.map(c => c.id);
    const prices = await fetchCoinGeckoPrices(coinIds);

    const coins = SUPPORTED_COINS.map(coin => ({
      ...coin,
      priceUsd: prices[coin.id] ?? coin.priceUsd,
      priceSource: prices[coin.id] ? 'coingecko' : 'fallback',
      priceUpdatedAt: new Date().toISOString(),
    }));

    res.json({ success: true, data: coins });
  } catch (error) {
    console.error('Coins fetch error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch supported coins',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

const recommendationSchema = z.object({
  hashrate: z.number().positive(),
  algorithm: z.string().default('RandomX'),
  electricityCost: z.number().nonnegative().default(0.12),
  cpuPowerWatts: z.number().positive().default(65),
});

router.post('/recommendations', async (req: Request, res: Response) => {
  try {
    const input = recommendationSchema.parse(req.body);

    const coinIds = SUPPORTED_COINS.map(c => c.id);
    const prices = await fetchCoinGeckoPrices(coinIds);

    const recommendations = SUPPORTED_COINS
      .filter(c => c.algorithm === input.algorithm)
      .map(coin => {
        const price = prices[coin.id] ?? coin.priceUsd;
        const networkHashrate = new Decimal(coin.networkHashrate);
        const blockReward = new Decimal(coin.blockReward);
        const blockTime = new Decimal(coin.blockTime);
        const userHashrate = new Decimal(input.hashrate);
        const poolFee = new Decimal(coin.poolFee);
        const electricityCost = new Decimal(input.electricityCost);
        const cpuPower = new Decimal(input.cpuPowerWatts);

        const dailyBlocks = new Decimal(86400).div(blockTime);
        const userShare = userHashrate.div(networkHashrate);
        const dailyCoins = userShare.mul(dailyBlocks).mul(blockReward);
        const dailyRevenueUsd = dailyCoins.mul(price).mul(new Decimal(1).minus(poolFee));
        const dailyPowerKwh = cpuPower.mul(24).div(1000);
        const dailyElectricityCost = dailyPowerKwh.mul(electricityCost);
        const dailyProfit = dailyRevenueUsd.minus(dailyElectricityCost);

        return {
          coin: coin.id,
          symbol: coin.symbol,
          name: coin.name,
          algorithm: coin.algorithm,
          estimatedHashrate: input.hashrate,
          networkHashrate: coin.networkHashrate,
          blockReward: coin.blockReward,
          blockTime: coin.blockTime,
          priceUsd: price,
          priceSource: prices[coin.id] ? 'coingecko' : 'fallback',
          poolFee: coin.poolFee,
          dailyCoins: dailyCoins.toNumber(),
          dailyRevenueUsd: dailyRevenueUsd.toNumber(),
          dailyElectricityCost: dailyElectricityCost.toNumber(),
          dailyProfitUsd: dailyProfit.toNumber(),
          profitable: dailyProfit.gt(0),
        };
      })
      .sort((a, b) => b.dailyProfitUsd - a.dailyProfitUsd);

    res.json({
      success: true,
      data: {
        recommendations,
        input: {
          hashrate: input.hashrate,
          algorithm: input.algorithm,
          electricityCost: input.electricityCost,
          cpuPowerWatts: input.cpuPowerWatts,
        },
        calculatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error('Recommendations error:', error);
    res.status(400).json({
      success: false,
      error: 'Invalid request',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export { router as coinRoutes };