'use client';

import { Tab } from '@/types';
import { LayoutDashboard, Wrench, Bot, Settings, Cpu, Zap, AlertTriangle } from 'lucide-react';
import { useHardware } from '@/hooks/useHardware';
import { clsx } from 'clsx';

const tabs: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'tools', label: 'Mining Tools', icon: Wrench },
  { id: 'ai', label: 'AI Assistant', icon: Bot },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ activeTab, onTabChange }: { activeTab: Tab; onTabChange: (tab: Tab) => void }) {
  const { compatibility, loading } = useHardware();

  return (
    <aside className="w-64 bg-card border-r border-border flex flex-col">
      <div className="p-4 border-b border-border">
        <h1 className="text-xl font-bold text-primary flex items-center gap-2">
          <Cpu className="w-5 h-5" />
          CryptoPilot AI
        </h1>
        <p className="text-xs text-muted-foreground mt-1">Personal Mining Assistant</p>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={clsx(
              'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
              activeTab === tab.id
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
            )}
          >
            <tab.icon className="w-5 h-5" />
            {tab.label}
            {tab.badge && (
              <span className="ml-auto px-2 py-0.5 text-xs bg-muted rounded-full">
                {tab.badge}
              </span>
            )}
          </button>
        ))}
      </nav>

      <div className="p-3 border-t border-border">
        <div className="space-y-2 text-xs">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Zap className="w-4 h-4" />
            <span>CPU Mining: <strong className="text-foreground">Ready</strong></span>
          </div>
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-mining-yellow" />
            <span className="text-muted-foreground">
              GPU Mining: <strong className="text-mining-yellow">Unsupported</strong>
            </span>
          </div>
          {compatibility && !loading && (
            <div className="pt-2 border-t border-border">
              <p className="text-muted-foreground">
                {compatibility.hardware.cpu.manufacturer} {compatibility.hardware.cpu.model}
              </p>
              <p className="text-muted-foreground">
                {compatibility.hardware.cpu.threads} threads · {compatibility.hardware.gpu.vendor} {compatibility.hardware.gpu.model}
              </p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}