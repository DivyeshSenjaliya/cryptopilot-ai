'use client';

import { Hash, CheckCircle, XCircle, Clock, Wifi, WifiOff, Cpu, Zap } from 'lucide-react';
import { clsx } from 'clsx';

interface MiningStatusProps {
  session: any;
  stats: any;
  compatibility: any;
}

export function MiningStatus({ session, stats, compatibility }: MiningStatusProps) {
  if (!session) {
    return (
      <div className="bg-card border border-border rounded-lg p-8 text-center">
        <Hash className="w-16 h-16 mx-auto text-muted-foreground/30 mb-4" />
        <h3 className="text-xl font-semibold mb-2">No Active Mining Session</h3>
        <p className="text-muted-foreground">
          Create a configuration in Mining Tools and approve it to start mining.
        </p>
      </div>
    );
  }

  const isRunning = session.status === 'ACTIVE';
  const hashrate = stats?.hashrate || 0;

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="p-4 border-b border-border flex items-center justify-between">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <Hash className="w-5 h-5" />
          Live Mining Status
        </h3>
        <div className={clsx('flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium', isRunning ? 'bg-mining-green/10 text-mining-green' : 'bg-muted text-muted-foreground')}>
          <span className={clsx('w-2 h-2 rounded-full', isRunning ? 'bg-mining-green animate-pulse' : 'bg-muted-foreground')} />
          {isRunning ? 'MINING' : 'STOPPED'}
        </div>
      </div>

      <div className="p-4 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <MetricCard
            label="Current Hashrate"
            value={hashrate > 0 ? `${(hashrate / 1000).toFixed(2)} kH/s` : '—'}
            icon={<Hash className="w-5 h-5" />}
            trend={hashrate > 0 ? 'up' : null}
          />
          <MetricCard
            label="Est. Daily (XMR)"
            value={hashrate > 0 ? estimateDailyXMR(hashrate) : '—'}
            icon={<Zap className="w-5 h-5" />}
          />
          <MetricCard
            label="Accepted Shares"
            value={stats?.acceptedShares?.toLocaleString() || '—'}
            icon={<CheckCircle className="w-5 h-5 text-mining-green" />}
          />
          <MetricCard
            label="Rejected Shares"
            value={stats?.rejectedShares?.toLocaleString() || '—'}
            icon={<XCircle className="w-5 h-5 text-mining-red" />}
          />
        </div>

        <div className="grid grid-cols-2 gap-4 pt-2 border-t border-border">
          <MetricCard
            label="Uptime"
            value={stats?.uptime ? formatUptime(stats.uptime) : '—'}
            icon={<Clock className="w-5 h-5" />}
          />
          <MetricCard
            label="Pool Connection"
            value={isRunning ? 'Connected' : 'Disconnected'}
            icon={isRunning ? <Wifi className="w-5 h-5 text-mining-green" /> : <WifiOff className="w-5 h-5 text-muted-foreground" />}
            status={isRunning ? 'active' : 'inactive'}
          />
        </div>

        <div className="pt-2 border-t border-border">
          <h4 className="text-sm font-medium mb-3">Configuration</h4>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <ConfigItem label="Coin" value={session.coin} />
            <ConfigItem label="Algorithm" value={session.algorithm} />
            <ConfigItem label="Miner" value={session.miner} />
            <ConfigItem label="Pool" value={session.pool} />
            <ConfigItem label="Threads" value={session.config?.threads?.toString() || '—'} />
            <ConfigItem label="CPU Priority" value={session.config?.cpuPriority?.toString() || 'Default'} />
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ label, value, icon, trend, status }: any) {
  return (
    <div className="bg-muted/50 rounded-lg p-4">
      <div className="flex items-center gap-2 mb-1">
        {icon}
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <div className={clsx('font-mono text-lg font-semibold', status === 'active' && 'text-mining-green', status === 'inactive' && 'text-mining-red')}>
        {value}
        {trend === 'up' && <span className="ml-1 text-mining-green">▲</span>}
      </div>
    </div>
  );
}

function ConfigItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="font-mono text-foreground">{value}</div>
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

function estimateDailyXMR(hashrate: number): string {
  const networkHashrate = 2_500_000_000;
  const blockReward = 0.6;
  const blockTime = 120;
  const dailyBlocks = 86400 / blockTime;
  const userShare = hashrate / networkHashrate;
  const dailyCoins = userShare * dailyBlocks * blockReward;
  return dailyCoins.toFixed(6);
}