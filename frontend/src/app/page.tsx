'use client';

import { useState } from 'react';
import { Dashboard } from '@/components/Dashboard';
import { MiningTools } from '@/components/MiningTools';
import { AIAssistant } from '@/components/AIAssistant';
import { Settings } from '@/components/Settings';
import { Sidebar } from '@/components/Sidebar';
import { HardwareProvider } from '@/hooks/useHardware';
import { SessionProvider } from '@/hooks/useSession';
import { Tab } from '@/types';

export default function Home() {
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');

  return (
    <HardwareProvider>
      <SessionProvider>
        <div className="flex h-screen overflow-hidden bg-background">
          <Sidebar activeTab={activeTab} onTabChange={setActiveTab} />
          <main className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto p-6">
              {activeTab === 'dashboard' && <Dashboard />}
              {activeTab === 'tools' && <MiningTools />}
              {activeTab === 'ai' && <AIAssistant />}
              {activeTab === 'settings' && <Settings />}
            </div>
          </main>
        </div>
      </SessionProvider>
    </HardwareProvider>
  );
}