'use client';

import { createContext, useContext, useEffect, useState, ReactNode } from 'react';

interface HardwareInfo {
  platform: string;
  architecture: string;
  cpu: {
    manufacturer: string;
    model: string;
    cores: number;
    threads: number;
    architecture: string;
  };
  gpu: {
    vendor: string;
    model: string;
    memory: number | null;
    metalSupport: string | null;
    supported: boolean;
  };
  memory: {
    total: number;
  };
  os: {
    version: string;
    build: string;
  };
  supportedMiners: string[];
  supportedAlgorithms: string[];
}

interface CompatibilityReport {
  hardware: HardwareInfo;
  cpuMining: {
    supported: boolean;
    algorithms: string[];
    recommendedMiners: string[];
    notes: string[];
  };
  gpuMining: {
    supported: boolean;
    algorithms: string[];
    recommendedMiners: string[];
    notes: string[];
    unsupportedReasons: string[];
  };
  summary: string;
}

interface HardwareContextType {
  hardware: HardwareInfo | null;
  compatibility: CompatibilityReport | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const HardwareContext = createContext<HardwareContextType | null>(null);

export function HardwareProvider({ children }: { children: ReactNode }) {
  const [hardware, setHardware] = useState<HardwareInfo | null>(null);
  const [compatibility, setCompatibility] = useState<CompatibilityReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHardware = async () => {
    try {
      setLoading(true);
      setError(null);
      const [hwRes, compatRes] = await Promise.all([
        fetch('/api/backend/system/hardware'),
        fetch('/api/backend/system/compatibility'),
      ]);

      if (!hwRes.ok || !compatRes.ok) throw new Error('Failed to fetch hardware');

      const hwData = await hwRes.json();
      const compatData = await compatRes.json();

      if (hwData.success) setHardware(hwData.data);
      if (compatData.success) setCompatibility(compatData.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHardware();
  }, []);

  return (
    <HardwareContext.Provider value={{ hardware, compatibility, loading, error, refresh: fetchHardware }}>
      {children}
    </HardwareContext.Provider>
  );
}

export function useHardware() {
  const context = useContext(HardwareContext);
  if (!context) {
    throw new Error('useHardware must be used within HardwareProvider');
  }
  return context;
}