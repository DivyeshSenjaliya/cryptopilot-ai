'use client';

import { useState, useEffect } from 'react';
import { useSession } from '@/hooks/useSession';
import { useHardware } from '@/hooks/useHardware';
import { apiGet, apiPost } from '@/hooks/useApi';
import { toast } from 'react-hot-toast';
import { Play, Square, Hash, CheckCircle, XCircle, TrendingUp, Loader2, RefreshCw, Wallet } from 'lucide-react';
import { clsx } from 'clsx';
import { MiningStatus } from './MiningStatus';
import { MiningLog } from './MiningLog';

type QuickCoin = 'litecoin' | 'dogecoin' | 'solana' | 'bitcoin' | 'monero';

const QUICK_COIN_PRESETS: Record<QuickCoin, { label: string; symbol: string; pool: string; port: number; placeholder: string }> = {
  litecoin: {
    label: 'LTC (Fastest)',
    symbol: 'LTC',
    pool: 'rx.unmineable.com',
    port: 3333,
    placeholder: 'ltc1... / L... / M...',
  },
  dogecoin: {
    label: 'DOGE',
    symbol: 'DOGE',
    pool: 'rx.unmineable.com',
    port: 3333,
    placeholder: 'D...',
  },
  solana: {
    label: 'SOL',
    symbol: 'SOL',
    pool: 'rx.unmineable.com',
    port: 3333,
    placeholder: 'Solana address...',
  },
  bitcoin: {
    label: 'BTC',
    symbol: 'BTC',
    pool: 'rx.unmineable.com',
    port: 3333,
    placeholder: '1... / 3... / bc1...',
  },
  monero: {
    label: 'XMR',
    symbol: 'XMR',
    pool: 'gulf.moneroocean.stream',
    port: 10001,
    placeholder: '4... or 8... (95-char XMR address)',
  },
};

export function Dashboard() {
  const { sessions, activeSession, stats, logs, loading, selectSession, startMining, stopMining, refreshSessions } = useSession();
  const { compatibility } = useHardware();
  const [quickCoin, setQuickCoin] = useState<QuickCoin>('litecoin');
  const [walletsByCoin, setWalletsByCoin] = useState<Record<string, string>>({});
  const [savedWallet, setSavedWallet] = useState('');
  const [quickStarting, setQuickStarting] = useState(false);

  useEffect(() => {
    apiGet<Record<string, string>>('/settings')
      .then((s) => {
        if (!s) return;
        const map: Record<string, string> = {
          litecoin: s.wallet_litecoin || '',
          dogecoin: s.wallet_dogecoin || '',
          solana: s.wallet_solana || '',
          bitcoin: s.wallet_bitcoin || s.walletAddress || '',
          monero: s.wallet_monero || '',
        };
        setWalletsByCoin(map);
        setSavedWallet(map.litecoin || '');
      })
      .catch(() => {});
  }, []);

  const handleQuickCoinChange = (coin: QuickCoin) => {
    setQuickCoin(coin);
    setSavedWallet(walletsByCoin[coin] || '');
  };

  const handleStart = async () => {
    if (!activeSession) return;
    try {
      await startMining(activeSession.id);
      toast.success('Mining started!');
    } catch (err: any) {
      toast.error(err.message || 'Failed to start mining');
    }
  };

  const handleStop = async () => {
    if (!activeSession) return;
    try {
      await stopMining(activeSession.id);
      toast.success('Mining stopped');
    } catch (err: any) {
      toast.error(err.message || 'Failed to stop mining');
    }
  };

  const handleQuickStart = async (walletOverride?: string) => {
    const wallet = (walletOverride ?? savedWallet).trim();
    const preset = QUICK_COIN_PRESETS[quickCoin];
    if (!wallet) {
      toast.error(`Please enter your ${preset.symbol} wallet address`);
      return;
    }
    setQuickStarting(true);
    try {
      await apiPost('/settings/bulk', { [`wallet_${quickCoin}`]: wallet });
      setWalletsByCoin((prev) => ({ ...prev, [quickCoin]: wallet }));
      const threads = Math.max(1, Math.floor((compatibility?.hardware.cpu.threads || 8) * 0.5));
      const approved = await apiPost<{ sessionId: string }>('/mining/config/approve', {
        coin: quickCoin,
        algorithm: 'RandomX',
        miner: 'XMRig',
        pool: preset.pool,
        port: preset.port,
        wallet,
        password: 'x',
        threads,
        cpuPriority: 2,
        apiPort: 3002,
      });
      await startMining(approved.sessionId);
      toast.success(`${preset.symbol} mining started!`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to start mining');
    } finally {
      setQuickStarting(false);
    }
  };

  if (!compatibility) {
    return <div className="flex items-center justify-center h-full">Loading hardware info...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Dashboard</h2>
          <p className="text-muted-foreground">Real-time mining overview</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => selectSession(null)}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm font-medium"
          >
            + New Session
          </button>
          <button
            onClick={refreshSessions}
            disabled={loading}
            className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-accent transition-colors"
          >
            Refresh
          </button>
        </div>
      </div>

      {sessions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {sessions.map((s) => {
            const isSelected = activeSession?.id === s.id;
            const isActive = s.status === 'ACTIVE';
            return (
              <button
                key={s.id}
                onClick={() => selectSession(s.id)}
                className={clsx(
                  'px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-2 transition-colors',
                  isSelected
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-card text-muted-foreground border-border hover:text-foreground'
                )}
              >
                <span className={clsx('w-2 h-2 rounded-full', isActive ? 'bg-mining-green animate-pulse' : 'bg-muted-foreground')} />
                <span className="uppercase">{s.coin}</span>
                <span className="opacity-70">{s.id.slice(0, 6)}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Status"
          value={activeSession ? 'Mining' : 'Stopped'}
          icon={activeSession ? <Hash className="w-5 h-5 text-mining-green animate-pulse" /> : <Hash className="w-5 h-5 text-muted-foreground" />}
          status={activeSession ? 'active' : 'inactive'}
        />
        <StatCard
          label="Hashrate"
          value={stats ? `${(stats.hashrate / 1000).toFixed(2)} kH/s` : '—'}
          icon={<TrendingUp className="w-5 h-5" />}
        />
        <StatCard
          label="Accepted"
          value={stats ? stats.acceptedShares.toLocaleString() : '—'}
          icon={<CheckCircle className="w-5 h-5 text-mining-green" />}
        />
        <StatCard
          label="Rejected"
          value={stats ? stats.rejectedShares.toLocaleString() : '—'}
          icon={<XCircle className="w-5 h-5 text-mining-red" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <MiningStatus session={activeSession} stats={stats} compatibility={compatibility} />

          <MiningLog logs={logs} />
        </div>

        <div className="space-y-6">
          <SessionControlPanel
            session={activeSession}
            stats={stats}
            compatibility={compatibility}
            savedWallet={savedWallet}
            onWalletChange={setSavedWallet}
            quickCoin={quickCoin}
            onQuickCoinChange={handleQuickCoinChange}
            onQuickStart={handleQuickStart}
            quickStarting={quickStarting}
            onStart={handleStart}
            onStop={handleStop}
            loading={loading}
          />

          <PoolRewardsCard
            coin={activeSession?.coin || quickCoin}
            walletAddress={activeSession?.walletAddress || savedWallet}
          />

          <HardwareOverview compatibility={compatibility} />
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon, status }: { label: string; value: string; icon: React.ReactNode; status?: 'active' | 'inactive' }) {
  return (
    <div className="bg-card border border-border rounded-lg p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="text-2xl font-bold text-foreground">{value}</p>
        </div>
        <div className={clsx('p-2 rounded-lg', status === 'active' ? 'bg-mining-green/10' : 'bg-muted')}>
          {icon}
        </div>
      </div>
      {status && (
        <div className={clsx('mt-2 flex items-center gap-1 text-sm', status === 'active' ? 'text-mining-green' : 'text-muted-foreground')}>
          <span className={clsx('w-2 h-2 rounded-full', status === 'active' ? 'bg-mining-green animate-pulse' : 'bg-muted-foreground')} />
          {status === 'active' ? 'Active' : 'Inactive'}
        </div>
      )}
    </div>
  );
}

function SessionControlPanel({
  session,
  stats,
  compatibility,
  savedWallet,
  onWalletChange,
  quickCoin,
  onQuickCoinChange,
  onQuickStart,
  quickStarting,
  onStart,
  onStop,
  loading,
}: any) {
  if (!session) {
    const preset = QUICK_COIN_PRESETS[quickCoin as QuickCoin] || QUICK_COIN_PRESETS.litecoin;
    return (
      <div className="bg-card border border-border rounded-lg p-6 space-y-4">
        <div className="text-center">
          <Hash className="w-10 h-10 mx-auto text-primary/70 mb-2" />
          <h3 className="text-lg font-semibold">Quick Start Mining</h3>
          <p className="text-muted-foreground text-xs mt-1">
            RandomX CPU mining via {preset.pool} ({preset.symbol} payout)
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(Object.keys(QUICK_COIN_PRESETS) as QuickCoin[]).map((coinKey) => (
            <button
              key={coinKey}
              type="button"
              onClick={() => onQuickCoinChange(coinKey)}
              className={clsx(
                'py-1.5 px-2 rounded-lg text-xs font-medium border transition-colors',
                quickCoin === coinKey
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-muted/40 text-muted-foreground border-border hover:text-foreground'
              )}
            >
              {QUICK_COIN_PRESETS[coinKey].label}
            </button>
          ))}
        </div>

        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">
            {preset.symbol} Wallet Address
          </label>
          <input
            type="text"
            value={savedWallet}
            onChange={(e) => onWalletChange(e.target.value)}
            placeholder={preset.placeholder}
            className="w-full bg-input border border-border rounded-lg px-3 py-2 text-xs font-mono text-foreground"
          />
        </div>

        <button
          onClick={() => onQuickStart(savedWallet)}
          disabled={quickStarting || !savedWallet.trim()}
          className="w-full py-3 bg-mining-green text-mining-green-foreground rounded-lg font-medium hover:bg-mining-green/90 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {quickStarting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Starting...
            </>
          ) : (
            <>
              <Play className="w-4 h-4" />
              Start {preset.symbol} Mining
            </>
          )}
        </button>

        <p className="text-xs text-center text-muted-foreground">
          {compatibility?.gpuMining.supported ? 'CPU + GPU mining available' : 'CPU mining only (Apple Silicon GPU unsupported)'}
        </p>
      </div>
    );
  }

  const isRunning = session.status === 'ACTIVE';
  const canStart = !isRunning;
  const canStop = isRunning;

  return (
    <div className="bg-card border border-border rounded-lg p-6">
      <h3 className="text-lg font-semibold mb-4">Session Control</h3>

      <div className="space-y-3 mb-4">
        <InfoRow label="Coin" value={session.coin} />
        <InfoRow label="Algorithm" value={session.algorithm} />
        <InfoRow label="Pool" value={session.pool} />
        <InfoRow label="Wallet" value={`${session.walletAddress.slice(0, 12)}...${session.walletAddress.slice(-8)}`} />
        <InfoRow label="Threads" value={session.config?.threads?.toString() || '—'} />
        <InfoRow label="Uptime" value={stats ? formatUptime(stats.uptime) : '—'} />
      </div>

      <div className="flex gap-3">
        <button
          onClick={onStart}
          disabled={!canStart || loading}
          className={clsx(
            'flex-1 py-3 rounded-lg font-medium transition-colors',
            canStart ? 'bg-mining-green text-mining-green-foreground hover:bg-mining-green/90' : 'bg-muted text-muted-foreground cursor-not-allowed'
          )}
        >
          <Play className="w-5 h-5 mx-auto" />
        </button>
        <button
          onClick={onStop}
          disabled={!canStop || loading}
          className={clsx(
            'flex-1 py-3 rounded-lg font-medium transition-colors',
            canStop ? 'bg-mining-red text-mining-red-foreground hover:bg-mining-red/90' : 'bg-muted text-muted-foreground cursor-not-allowed'
          )}
        >
          <Square className="w-5 h-5 mx-auto" />
        </button>
      </div>

      {loading && (
        <div className="mt-3 text-center text-sm text-muted-foreground">
          Processing...
        </div>
      )}
    </div>
  );
}

function PoolRewardsCard({ coin, walletAddress }: { coin: string; walletAddress: string }) {
  const [balance, setBalance] = useState<{ pendingBalance: string; totalPaid: string; lastSyncedAt: string | null } | null>(null);
  const [syncing, setSyncing] = useState(false);

  const loadCached = async () => {
    if (!walletAddress.trim()) return;
    try {
      const data = await apiGet<{ pendingBalance: string; totalPaid: string; lastSyncedAt: string | null }>(
        `/rewards/balance?coin=${encodeURIComponent(coin)}&walletAddress=${encodeURIComponent(walletAddress.trim())}`
      );
      setBalance(data);
    } catch {
      // Ignore initial load errors
    }
  };

  useEffect(() => {
    loadCached();
  }, [coin, walletAddress]);

  const handleSync = async () => {
    if (!walletAddress.trim()) {
      toast.error('Enter a wallet address first');
      return;
    }
    setSyncing(true);
    try {
      const data = await apiPost<{ pendingBalance: string; totalPaid: string; lastSyncedAt: string }>(
        '/rewards/sync',
        { coin, walletAddress: walletAddress.trim() }
      );
      setBalance(data);
      toast.success('Pool rewards synced');
    } catch (err: any) {
      toast.error(err.message || 'Failed to sync pool rewards');
    } finally {
      setSyncing(false);
    }
  };

  const symbol = QUICK_COIN_PRESETS[coin as QuickCoin]?.symbol || coin.toUpperCase();

  return (
    <div className="bg-card border border-border rounded-lg p-6 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <Wallet className="w-5 h-5" />
          Pool Rewards ({symbol})
        </h3>
        <button
          onClick={handleSync}
          disabled={syncing || !walletAddress.trim()}
          className="px-3 py-1.5 bg-secondary text-secondary-foreground rounded-lg text-xs font-medium hover:bg-accent transition-colors disabled:opacity-50 flex items-center gap-1.5"
        >
          <RefreshCw className={clsx('w-3.5 h-3.5', syncing && 'animate-spin')} />
          {syncing ? 'Syncing...' : 'Sync'}
        </button>
      </div>

      {!walletAddress.trim() ? (
        <p className="text-xs text-muted-foreground">Enter a wallet address to check pool rewards.</p>
      ) : (
        <div className="space-y-2 text-sm">
          <InfoRow label="Pending" value={`${balance?.pendingBalance ?? '0'} ${symbol}`} />
          <InfoRow label="Total Paid" value={`${balance?.totalPaid ?? '0'} ${symbol}`} />
          <InfoRow
            label="Last Synced"
            value={balance?.lastSyncedAt ? new Date(balance.lastSyncedAt).toLocaleTimeString() : 'Never'}
          />
        </div>
      )}
    </div>
  );
}

function HardwareOverview({ compatibility }: { compatibility: any }) {
  return (
    <div className="bg-card border border-border rounded-lg p-6">
      <h3 className="text-lg font-semibold mb-4">Hardware Overview</h3>
      <div className="space-y-3 text-sm">
        <InfoRow label="CPU" value={`${compatibility.hardware.cpu.manufacturer} ${compatibility.hardware.cpu.model}`} />
        <InfoRow label="Cores/Threads" value={`${compatibility.hardware.cpu.cores} / ${compatibility.hardware.cpu.threads}`} />
        <InfoRow label="Architecture" value={compatibility.hardware.cpu.architecture} />
        <InfoRow label="GPU" value={`${compatibility.hardware.gpu.vendor} ${compatibility.hardware.gpu.model}`} />
        <InfoRow
          label="GPU Mining"
          value={compatibility.gpuMining.supported ? 'Supported' : 'Not Supported'}
          status={compatibility.gpuMining.supported ? 'active' : 'inactive'}
        />
        <InfoRow label="RAM" value={`${(compatibility.hardware.memory.total / (1024 ** 3)).toFixed(1)} GB`} />
        <InfoRow label="macOS" value={compatibility.hardware.os.version} />
      </div>
    </div>
  );
}

function InfoRow({ label, value, status }: { label: string; value: string; status?: 'active' | 'inactive' }) {
  return (
    <div className="flex justify-between items-center py-1 border-b border-border/50 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className={clsx('font-mono text-foreground', status === 'active' && 'text-mining-green', status === 'inactive' && 'text-mining-red')}>
        {value}
      </span>
    </div>
  );
}

function formatUptime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${secs}s`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}