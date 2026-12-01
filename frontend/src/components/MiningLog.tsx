'use client';

import { Terminal, Download, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';

interface MiningLogProps {
  logs: Array<{ level: string; message: string; timestamp: string }>;
}

const MINING_LOG_KEYWORDS = [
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
  'started ',
  'mining ',
  'connect',
  'error',
  'failed',
  'timeout',
];

function isCryptoMiningLog(message: string): boolean {
  const clean = message.replace(/\x1B\[[0-9;]*[mGKHF]/g, '').trim();
  if (!clean || clean.startsWith('*') || clean.startsWith('Mining started with ')) {
    return false;
  }
  const lower = clean.toLowerCase();
  return MINING_LOG_KEYWORDS.some((kw) => lower.includes(kw));
}

export function MiningLog({ logs }: MiningLogProps) {
  const [filter, setFilter] = useState<'all' | 'info' | 'warn' | 'error'>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (autoScroll && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const filteredLogs = logs
    .filter((log) => isCryptoMiningLog(log.message))
    .filter((log) => filter === 'all' || log.level.toLowerCase() === filter);

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden flex flex-col h-[350px]">
      <div className="p-3 border-b border-border flex items-center justify-between">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Terminal className="w-4 h-4" />
          Miner Logs
        </h3>
        <div className="flex items-center gap-2">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as any)}
            className="bg-input border border-border rounded px-2 py-1 text-xs text-foreground"
          >
            <option value="all">All</option>
            <option value="info">Info</option>
            <option value="warn">Warn</option>
            <option value="error">Error</option>
          </select>
          <label className="flex items-center gap-1 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
              className="rounded border-border"
            />
            Auto-scroll
          </label>
          <button
            onClick={() => navigator.clipboard.writeText(filteredLogs.map(l => `[${l.timestamp}] ${l.level}: ${l.message}`).join('\n'))}
            className="p-1 hover:bg-accent rounded transition-colors"
            title="Copy logs"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            onClick={() => setFilter('all')}
            className="p-1 hover:bg-accent rounded transition-colors"
            title="Clear filter"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={logRef}
        className="flex-1 overflow-y-auto p-3 font-mono text-xs scrollbar-thin"
        onScroll={() => {
          if (logRef.current) {
            const { scrollTop, scrollHeight, clientHeight } = logRef.current;
            const atBottom = scrollHeight - scrollTop === clientHeight;
            if (!atBottom) setAutoScroll(false);
          }
        }}
      >
        {filteredLogs.length === 0 ? (
          <div className="text-center text-muted-foreground py-8">
            No logs yet. Start mining to see output.
          </div>
        ) : (
          filteredLogs.map((log, index) => (
            <LogEntry key={index} log={log} />
          ))
        )}
      </div>
    </div>
  );
}

function LogEntry({ log }: { log: { level: string; message: string; timestamp: string } }) {
  const levelColors = {
    info: 'text-foreground',
    warn: 'text-mining-yellow',
    error: 'text-mining-red',
    debug: 'text-muted-foreground',
  };

  const levelIcons = {
    info: '▶',
    warn: '⚠',
    error: '✗',
    debug: '◆',
  };

  const level = log.level.toLowerCase() as keyof typeof levelColors;
  const cleanMessage = log.message.replace(/\x1B\[[0-9;]*[mGKHF]/g, '');

  return (
    <div className="flex gap-2 py-0.5 border-b border-border/30 last:border-0">
      <span className="text-muted-foreground whitespace-nowrap">{log.timestamp.slice(11, 23)}</span>
      <span className={clsx('whitespace-nowrap', levelColors[level] || 'text-foreground')}>
        {levelIcons[level] || '▶'}
      </span>
      <span className="text-foreground break-all">{cleanMessage}</span>
    </div>
  );
}