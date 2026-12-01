'use client';

import React, { useState, useEffect } from 'react';
import { apiGet, apiPost } from '@/hooks/useApi';
import { toast } from 'react-hot-toast';
import { Save, Loader2, Key, Wallet, Zap, Cpu, Globe, DollarSign, Shield, CheckCircle, Bot } from 'lucide-react';
import { clsx } from 'clsx';

interface Settings {
  walletAddress: string;
  miningPoolUrl: string;
  miningPoolPort: string;
  electricityCostKwh: string;
  fiatCurrency: string;
  cpuThreadLimit: string;
  temperatureLimit: string;
  xmrigPath: string;
  xmrigApiPort: string;
  xmrigApiToken: string;
  openaiApiKey: string;
}

const DEFAULT_SETTINGS: Settings = {
  walletAddress: '',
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

export function Settings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showXmrigToken, setShowXmrigToken] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const data = await apiGet<Settings>('/settings');
      setSettings({ ...DEFAULT_SETTINGS, ...data });
    } catch (err) {
      console.error('Failed to load settings:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (key: keyof Settings, value: string) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiPost('/settings/bulk', settings);
      toast.success('Settings saved');
      loadSettings();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex items-center justify-center h-full">Loading...</div>;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold">Settings</h2>
        <p className="text-muted-foreground">Configure your mining application</p>
      </div>

      <div className="bg-card border border-border rounded-lg p-6 space-y-6">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <Wallet className="w-5 h-5" />
          Wallet & Pool
        </h3>
        <div className="space-y-4">
          <SettingInput
            label="Wallet Address"
            value={settings.walletAddress}
            onChange={(v) => handleChange('walletAddress', v)}
            placeholder="4AdUndXHHZ6cfufTMvppY6JwXNouMBzSkbLYfpAV5Usx3skxNgpYPT..."
            icon={Wallet}
            help="Your public Monero payout address. Never enter private keys."
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SettingInput
              label="Pool URL"
              value={settings.miningPoolUrl}
              onChange={(v) => handleChange('miningPoolUrl', v)}
              placeholder="gulf.moneroocean.stream"
              icon={Globe}
            />
            <SettingInput
              label="Pool Port"
              value={settings.miningPoolPort}
              onChange={(v) => handleChange('miningPoolPort', v)}
              type="number"
              icon={Globe}
            />
          </div>
        </div>
      </div>

      <div className="bg-card border border-border rounded-lg p-6 space-y-6">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <Cpu className="w-5 h-5" />
          Mining Configuration
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SettingInput
            label="CPU Thread Limit (%)"
            value={settings.cpuThreadLimit}
            onChange={(v) => handleChange('cpuThreadLimit', v)}
            type="number"
            min="10"
            max="100"
            icon={Cpu}
            help="Percentage of logical threads to use (recommended: 50)"
          />
          <SettingInput
            label="Temperature Limit (°C)"
            value={settings.temperatureLimit}
            onChange={(v) => handleChange('temperatureLimit', v)}
            type="number"
            min="50"
            max="95"
            icon={Zap}
            help="Auto-pause if CPU exceeds this temperature (if sensors available)"
          />
          <SettingInput
            label="XMRig Path"
            value={settings.xmrigPath}
            onChange={(v) => handleChange('xmrigPath', v)}
            placeholder="/usr/local/bin/xmrig"
            icon={Cpu}
            help="Full path to XMRig executable"
          />
          <SettingInput
            label="XMRig API Port"
            value={settings.xmrigApiPort}
            onChange={(v) => handleChange('xmrigApiPort', v)}
            type="number"
            icon={Cpu}
            help="Local API port for monitoring (default: 3000)"
          />
          <SettingInput
            label="XMRig API Token"
            value={settings.xmrigApiToken}
            onChange={(v) => handleChange('xmrigApiToken', v)}
            type={showXmrigToken ? 'text' : 'password'}
            icon={Shield}
            toggleVisibility={showXmrigToken}
            onToggleVisibility={() => setShowXmrigToken(!showXmrigToken)}
            help="Optional token for API authentication"
          />
        </div>
      </div>

      <div className="bg-card border border-border rounded-lg p-6 space-y-6">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <DollarSign className="w-5 h-5" />
          Profitability Calculation
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SettingInput
            label="Electricity Cost (per kWh)"
            value={settings.electricityCostKwh}
            onChange={(v) => handleChange('electricityCostKwh', v)}
            type="number"
            step="0.01"
            min="0"
            icon={DollarSign}
            help="Your electricity cost for profit calculations"
          />
          <SettingInput
            label="Fiat Currency"
            value={settings.fiatCurrency}
            onChange={(v) => handleChange('fiatCurrency', v)}
            icon={DollarSign}
            help="Display currency for earnings"
          />
        </div>
      </div>

      <div className="bg-card border border-border rounded-lg p-6 space-y-6">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <Bot className="w-5 h-5" />
          AI Assistant
        </h3>
        <SettingInput
          label="OpenAI API Key"
          value={settings.openaiApiKey}
          onChange={(v) => handleChange('openaiApiKey', v)}
          type={showApiKey ? 'text' : 'password'}
          placeholder="sk-..."
          icon={Key}
          toggleVisibility={showApiKey}
          onToggleVisibility={() => setShowApiKey(!showApiKey)}
          help="Required for AI mining recommendations. Stored locally only."
        />
        <p className="text-sm text-muted-foreground">
          Your API key is stored locally in the SQLite database and never sent to any third party except OpenAI.
        </p>
      </div>

      <div className="flex gap-3 justify-end">
        <button
          onClick={loadSettings}
          className="px-4 py-3 bg-secondary text-secondary-foreground rounded-lg hover:bg-accent transition-colors"
        >
          Reset to Saved
        </button>
        <button
          onClick={handleSave}
          disabled={saving}
          className="px-6 py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center gap-2"
        >
          <Save className="w-5 h-5" />
          {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Save Settings'}
        </button>
      </div>
    </div>
  );
}

interface SettingInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  icon?: React.ComponentType<{ className?: string }>;
  help?: string;
  toggleVisibility?: boolean;
  onToggleVisibility?: () => void;
  min?: string;
  max?: string;
  step?: string;
}

function SettingInput({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  icon,
  help,
  toggleVisibility,
  onToggleVisibility,
  min,
  max,
  step,
}: SettingInputProps) {
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium">{label}</label>
      <div className="relative">
        {icon && React.createElement(icon, { className: "absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" })}
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          min={min}
          max={max}
          step={step}
          className={clsx(
            'w-full bg-input border border-border rounded-lg text-foreground placeholder:text-muted-foreground transition-colors',
            icon ? 'pl-10' : 'pl-4',
            toggleVisibility !== undefined ? 'pr-12' : 'pr-4',
            'py-3'
          )}
        />
        {toggleVisibility !== undefined && (
          <button
            onClick={onToggleVisibility}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            {toggleVisibility ? <CheckCircle className="w-5 h-5" /> : <Key className="w-5 h-5" />}
          </button>
        )}
      </div>
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </div>
  );
}