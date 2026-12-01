'use client';

import { useState, useEffect } from 'react';
import { useHardware } from '@/hooks/useHardware';
import { useSession } from '@/hooks/useSession';
import { apiPost, apiGet } from '@/hooks/useApi';
import { toast } from 'react-hot-toast';
import { CheckCircle, XCircle, AlertTriangle, Cpu, Zap, Save, Play, Loader2 } from 'lucide-react';
import { clsx } from 'clsx';

interface Coin {
  id: string;
  symbol: string;
  name: string;
  algorithm: string;
  defaultPool?: string;
  defaultPort?: number;
  priceUsd: number;
}

export function MiningTools() {
  const { compatibility } = useHardware();
  const { startMining, refreshSessions } = useSession();
  const [step, setStep] = useState<'config' | 'preview' | 'approved'>('config');
  const [coins, setCoins] = useState<Coin[]>([]);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  const [approvedSession, setApprovedSession] = useState<any>(null);

  const [form, setForm] = useState({
    coin: 'bitcoin',
    algorithm: 'RandomX',
    miner: 'XMRig',
    pool: 'rx.unmineable.com',
    port: 3333,
    wallet: '',
    password: 'x',
    threads: 4,
    cpuPriority: 2,
    apiPort: 3002,
    apiToken: '',
  });

  const maxThreads = compatibility?.hardware.cpu.threads || 10;
  const recommendedThreads = Math.max(1, Math.floor(maxThreads * 0.5));

  const fetchCoins = async () => {
    try {
      const data = await apiGet<Coin[]>('/coins/supported');
      setCoins(data);
    } catch (err) {
      console.error('Failed to fetch coins:', err);
    }
  };

  useEffect(() => {
    fetchCoins();
    apiGet<{ walletAddress?: string; xmrigApiPort?: string }>('/settings')
      .then((settings) => {
        const parsedPort = settings.xmrigApiPort ? parseInt(settings.xmrigApiPort, 10) : 3002;
        const safePort = !parsedPort || parsedPort === 3000 || parsedPort === 3001 ? 3002 : parsedPort;
        setForm((prev) => ({
          ...prev,
          wallet: settings.walletAddress || prev.wallet,
          apiPort: safePort,
        }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (compatibility?.hardware.cpu.threads) {
      setForm((prev) => ({
        ...prev,
        threads: Math.max(1, Math.floor(compatibility.hardware.cpu.threads * 0.5)),
      }));
    }
  }, [compatibility?.hardware.cpu.threads]);

  const handlePreview = async () => {
    if (!form.wallet) {
      toast.error('Please enter a wallet address');
      return;
    }
    setLoading(true);
    try {
      const data = await apiPost('/mining/config/preview', form);
      setPreview(data);
      setStep('preview');
      toast.success('Configuration preview generated');
    } catch (err: any) {
      toast.error(err.message || 'Failed to generate preview');
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async () => {
    setLoading(true);
    try {
      const data = await apiPost<{ sessionId: string; message: string }>('/mining/config/approve', form);
      setApprovedSession(data);
      setStep('approved');
      await refreshSessions();
      toast.success('Configuration approved! Ready to start mining.');
    } catch (err: any) {
      toast.error(err.message || 'Failed to approve configuration');
    } finally {
      setLoading(false);
    }
  };

  const handleStart = async () => {
    if (!approvedSession?.sessionId) return;
    toast.loading('Starting miner...', { id: 'start' });
    try {
      await startMining(approvedSession.sessionId);
      toast.success('Mining started!', { id: 'start' });
    } catch (err: any) {
      toast.error(err.message || 'Failed to start mining', { id: 'start' });
    }
  };

  if (!compatibility) return <div className="flex items-center justify-center h-full">Loading...</div>;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-bold">Mining Tools</h2>
        <p className="text-muted-foreground">Configure and manage your mining setup</p>
      </div>

      {step === 'config' && (
        <ConfigForm
          form={form}
          setForm={setForm}
          coins={coins}
          compatibility={compatibility}
          recommendedThreads={recommendedThreads}
          maxThreads={maxThreads}
          onPreview={handlePreview}
          loading={loading}
          fetchCoins={fetchCoins}
        />
      )}

      {step === 'preview' && (
        <PreviewStep
          preview={preview}
          form={form}
          compatibility={compatibility}
          onBack={() => setStep('config')}
          onApprove={handleApprove}
          loading={loading}
        />
      )}

      {step === 'approved' && (
        <ApprovedStep
          session={approvedSession}
          onStart={handleStart}
          onNewConfig={() => { setStep('config'); setApprovedSession(null); }}
        />
      )}

      <HardwareCompatibilityCard compatibility={compatibility} />
    </div>
  );
}

function ConfigForm({ form, setForm, coins, compatibility, recommendedThreads, maxThreads, onPreview, loading, fetchCoins }: any) {
  return (
    <div className="bg-card border border-border rounded-lg p-6 space-y-6">
      <h3 className="text-lg font-semibold">Mining Configuration</h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">Cryptocurrency</label>
          <select
            value={form.coin}
            onChange={(e) => {
              const selected = coins.find((c: Coin) => c.id === e.target.value);
              setForm({
                ...form,
                coin: e.target.value,
                algorithm: selected?.algorithm || 'RandomX',
                pool: selected?.defaultPool || form.pool,
                port: selected?.defaultPort || form.port,
              });
            }}
            className="w-full bg-input border border-border rounded px-3 py-2 text-foreground"
          >
            {coins.length === 0 ? (
              <option value="bitcoin">Bitcoin (RandomX Payout) (BTC)</option>
            ) : (
              coins.map((coin: Coin) => (
                <option key={coin.id} value={coin.id}>{coin.name} ({coin.symbol}) - ${coin.priceUsd.toLocaleString()}</option>
              ))
            )}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Mining Algorithm</label>
          <input
            value={form.algorithm}
            readOnly
            className="w-full bg-input border border-border rounded px-3 py-2 text-foreground"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Miner Software</label>
          <select
            value={form.miner}
            onChange={(e) => setForm({ ...form, miner: e.target.value })}
            className="w-full bg-input border border-border rounded px-3 py-2 text-foreground"
          >
            <option value="XMRig">XMRig (CPU)</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Pool URL</label>
          <input
            value={form.pool}
            onChange={(e) => setForm({ ...form, pool: e.target.value })}
            className="w-full bg-input border border-border rounded px-3 py-2 text-foreground font-mono text-sm"
            placeholder="gulf.moneroocean.stream"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Pool Port</label>
          <input
            type="number"
            value={form.port}
            onChange={(e) => setForm({ ...form, port: parseInt(e.target.value) })}
            className="w-full bg-input border border-border rounded px-3 py-2 text-foreground"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-1">
            {form.coin === 'bitcoin' ? 'Bitcoin (BTC) Wallet Address (Required)' : 'Wallet Address (Required)'}
          </label>
          <input
            value={form.wallet}
            onChange={(e) => setForm({ ...form, wallet: e.target.value.trim() })}
            className="w-full bg-input border border-border rounded px-3 py-2 text-foreground font-mono text-sm"
            placeholder={form.coin === 'bitcoin' ? 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh' : '4AdUndXHHZ6cfufTMvppY6JwXNouMBzSkbLYfpAV5Usx3skxNgpYPT...'}
          />
          <p className="text-xs text-muted-foreground mt-1">
            {form.coin === 'bitcoin'
              ? 'Your public BTC payout address (1..., 3..., or bc1...). XMRig mines RandomX and Unmineable pays out in BTC. Never enter private keys.'
              : 'Your public payout address. Never enter private keys or seed phrases.'}
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Pool Password</label>
          <input
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="w-full bg-input border border-border rounded px-3 py-2 text-foreground"
            placeholder="x"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">CPU Threads</label>
          <input
            type="number"
            min={1}
            max={maxThreads}
            value={form.threads}
            onChange={(e) => setForm({ ...form, threads: parseInt(e.target.value) })}
            className="w-full bg-input border border-border rounded px-3 py-2 text-foreground"
          />
          <p className="text-xs text-muted-foreground mt-1">Recommended: {recommendedThreads} (50% of {maxThreads} logical threads)</p>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">CPU Priority (0-5)</label>
          <input
            type="number"
            min={0}
            max={5}
            value={form.cpuPriority}
            onChange={(e) => setForm({ ...form, cpuPriority: parseInt(e.target.value) })}
            className="w-full bg-input border border-border rounded px-3 py-2 text-foreground"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">API Port (for monitoring)</label>
          <input
            type="number"
            value={form.apiPort}
            onChange={(e) => setForm({ ...form, apiPort: parseInt(e.target.value) })}
            className="w-full bg-input border border-border rounded px-3 py-2 text-foreground"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">API Token (optional)</label>
          <input
            value={form.apiToken}
            onChange={(e) => setForm({ ...form, apiToken: e.target.value })}
            className="w-full bg-input border border-border rounded px-3 py-2 text-foreground font-mono text-sm"
            placeholder="auto-generated if empty"
          />
        </div>
      </div>

      <div className="flex gap-3 pt-4 border-t border-border">
        <button
          onClick={onPreview}
          disabled={loading || !form.wallet}
          className="flex-1 py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          <Save className="w-5 h-5 mr-2" />
          Generate Preview
        </button>
        <button
          onClick={fetchCoins}
          disabled={loading}
          className="px-4 py-3 bg-secondary text-secondary-foreground rounded-lg hover:bg-accent transition-colors"
        >
          Refresh Coins
        </button>
      </div>
    </div>
  );
}

function PreviewStep({ preview, form, compatibility, onBack, onApprove, loading }: any) {
  return (
    <div className="bg-card border border-border rounded-lg p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">Configuration Preview</h3>
        <button onClick={onBack} className="text-muted-foreground hover:text-foreground">← Back</button>
      </div>

      <div className="bg-muted/50 rounded-lg p-4 font-mono text-sm overflow-x-auto">
        <div className="text-green-400 mb-2">$ {preview.executable} {preview.args.join(' ')}</div>
        <div className="text-muted-foreground">Estimated hashrate: ~{preview.estimatedHashrate} H/s</div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-3">
          <h4 className="font-medium">Mining Config</h4>
          <ConfigRow label="Coin" value={form.coin} />
          <ConfigRow label="Algorithm" value={form.algorithm} />
          <ConfigRow label="Pool" value={`${form.pool}:${form.port}`} />
          <ConfigRow label="Wallet" value={`${form.wallet.slice(0, 16)}...${form.wallet.slice(-8)}`} />
          <ConfigRow label="Threads" value={form.threads.toString()} />
        </div>
        <div className="space-y-3">
          <h4 className="font-medium">Hardware Compatibility</h4>
          <ConfigRow label="CPU Mining" value="Supported" status="active" />
          <ConfigRow label="GPU Mining" value={compatibility.gpuMining.supported ? 'Supported' : 'Unsupported'} status={compatibility.gpuMining.supported ? 'active' : 'inactive'} />
          <ConfigRow label="Algorithm" value={compatibility.cpuMining.algorithms.join(', ')} />
          <ConfigRow label="Miner" value={compatibility.cpuMining.recommendedMiners.join(', ')} />
        </div>
      </div>

      <div className="p-4 bg-mining-yellow/10 border border-mining-yellow/30 rounded-lg">
        <h4 className="font-medium flex items-center gap-2 text-mining-yellow">
          <AlertTriangle className="w-4 h-4" />
          Important Notes
        </h4>
        <ul className="text-sm text-muted-foreground mt-2 space-y-1">
          <li>• GPU mining is not supported on Apple Silicon (Metal API incompatible)</li>
          <li>• Only CPU mining with RandomX algorithm is available</li>
          <li>• Conservative thread limit (50%) prevents system overload</li>
          <li>• Mining will increase CPU temperature and power consumption</li>
          <li>• Ensure adequate cooling before starting</li>
        </ul>
      </div>

      <div className="flex gap-3 pt-4 border-t border-border">
        <button onClick={onBack} className="px-4 py-3 bg-secondary text-secondary-foreground rounded-lg hover:bg-accent transition-colors">
          Back
        </button>
        <button
          onClick={onApprove}
          disabled={loading}
          className="flex-1 py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          <CheckCircle className="w-5 h-5 mr-2" />
          Approve & Ready to Mine
        </button>
      </div>
    </div>
  );
}

function ApprovedStep({ session, onStart, onNewConfig }: any) {
  return (
    <div className="bg-card border border-border rounded-lg p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-mining-green flex items-center gap-2">
          <CheckCircle className="w-5 h-5" />
          Configuration Approved
        </h3>
      </div>

      <div className="bg-mining-green/10 border border-mining-green/30 rounded-lg p-4">
        <p className="font-medium">Session ID: <span className="font-mono text-sm">{session.sessionId}</span></p>
        <p className="text-sm text-muted-foreground mt-1">Your mining configuration is ready. Click Start Mining to begin.</p>
      </div>

      <div className="flex gap-3">
        <button
          onClick={onStart}
          className="flex-1 py-3 bg-mining-green text-mining-green-foreground rounded-lg font-medium hover:bg-mining-green/90 transition-colors flex items-center justify-center gap-2"
        >
          <Play className="w-5 h-5" />
          Start Mining
        </button>
        <button
          onClick={onNewConfig}
          className="px-4 py-3 bg-secondary text-secondary-foreground rounded-lg hover:bg-accent transition-colors"
        >
          New Configuration
        </button>
      </div>
    </div>
  );
}

function HardwareCompatibilityCard({ compatibility }: { compatibility: any }) {
  return (
    <div className="bg-card border border-border rounded-lg p-6">
      <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
        <Cpu className="w-5 h-5" />
        Hardware Compatibility Report
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <h4 className="font-medium mb-3 flex items-center gap-2 text-mining-green">
            <CheckCircle className="w-4 h-4" />
            CPU Mining: Supported
          </h4>
          <ul className="space-y-1 text-sm text-muted-foreground">
            {compatibility.cpuMining.notes.map((note: string, i: number) => (
              <li key={i} className="flex items-center gap-2">• {note}</li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="font-medium mb-3 flex items-center gap-2 text-mining-red">
            <XCircle className="w-4 h-4" />
            GPU Mining: Unsupported
          </h4>
          <ul className="space-y-1 text-sm text-muted-foreground">
            {compatibility.gpuMining.unsupportedReasons.map((reason: string, i: number) => (
              <li key={i} className="flex items-center gap-2">• {reason}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-4 pt-4 border-t border-border">
        <h4 className="font-medium mb-2">Detected Hardware</h4>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <HardwareItem label="CPU" value={`${compatibility.hardware.cpu.manufacturer} ${compatibility.hardware.cpu.model}`} />
          <HardwareItem label="Cores/Threads" value={`${compatibility.hardware.cpu.cores} / ${compatibility.hardware.cpu.threads}`} />
          <HardwareItem label="Architecture" value={compatibility.hardware.cpu.architecture} />
          <HardwareItem label="GPU" value={`${compatibility.hardware.gpu.vendor} ${compatibility.hardware.gpu.model}`} />
          <HardwareItem label="Metal" value={compatibility.hardware.gpu.metalSupport || 'N/A'} />
          <HardwareItem label="RAM" value={`${(compatibility.hardware.memory.total / (1024 ** 3)).toFixed(1)} GB`} />
        </div>
      </div>
    </div>
  );
}

function ConfigRow({ label, value, status }: { label: string; value: string; status?: 'active' | 'inactive' }) {
  return (
    <div className="flex justify-between py-1">
      <span className="text-muted-foreground">{label}</span>
      <span className={clsx('font-mono', status === 'active' && 'text-mining-green', status === 'inactive' && 'text-mining-red')}>
        {value}
      </span>
    </div>
  );
}

function HardwareItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="font-mono text-foreground">{value}</div>
    </div>
  );
}