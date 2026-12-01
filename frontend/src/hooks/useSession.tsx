'use client';

import { createContext, useContext, useState, useEffect, ReactNode, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

interface MiningSession {
  id: string;
  coin: string;
  algorithm: string;
  miner: string;
  pool: string;
  walletAddress: string;
  startedAt: string;
  stoppedAt: string | null;
  status: string;
  config: any;
}

interface MinerStats {
  hashrate: number;
  acceptedShares: number;
  rejectedShares: number;
  uptime: number;
  timestamp: string;
}

interface MiningLog {
  level: string;
  message: string;
  timestamp: string;
}

interface SessionContextType {
  sessions: MiningSession[];
  activeSession: MiningSession | null;
  stats: MinerStats | null;
  logs: MiningLog[];
  loading: boolean;
  socket: Socket | null;
  connect: (sessionId: string) => void;
  disconnect: () => void;
  selectSession: (sessionId: string | null) => void;
  startMining: (sessionId: string) => Promise<void>;
  stopMining: (sessionId: string) => Promise<void>;
  refreshSessions: () => Promise<void>;
}

const SessionContext = createContext<SessionContextType | null>(null);

function getUrlSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('session');
}

function setUrlSessionId(sessionId: string | null): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (sessionId) {
    url.searchParams.set('session', sessionId);
  } else {
    url.searchParams.delete('session');
  }
  window.history.replaceState({}, '', url.toString());
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [sessions, setSessions] = useState<MiningSession[]>([]);
  const [activeSession, setActiveSession] = useState<MiningSession | null>(null);
  const [stats, setStats] = useState<MinerStats | null>(null);
  const [logs, setLogs] = useState<MiningLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [socket, setSocket] = useState<Socket | null>(null);
  const pinnedSessionIdRef = useRef<string | null>(getUrlSessionId());

  const fetchSessions = useCallback(async () => {
    try {
      const res = await fetch('/api/backend/mining/status');
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.data)) {
          setSessions(data.data);
          const pinnedId = pinnedSessionIdRef.current;
          const pinned = pinnedId ? data.data.find((s: MiningSession) => s.id === pinnedId) : null;
          if (pinned) {
            setActiveSession(pinned);
          } else if (pinnedId === null && getUrlSessionId() === null) {
            const running = data.data.find((s: MiningSession) => s.status === 'ACTIVE');
            const approved = data.data.find((s: MiningSession) => s.status === 'APPROVED');
            setActiveSession(running || approved || data.data[0] || null);
          }
        }
      }
    } catch (err) {
      console.error('Failed to fetch sessions:', err);
    }
  }, []);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const connect = useCallback((sessionId: string) => {
    if (socket?.connected) socket.disconnect();

    fetch(`/api/backend/mining/logs?sessionId=${encodeURIComponent(sessionId)}&limit=100`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data?.success && Array.isArray(data.data)) {
          setLogs(
            data.data.map((l: any) => ({
              level: l.level,
              message: l.message,
              timestamp: l.createdAt || new Date().toISOString(),
            }))
          );
        }
      })
      .catch(() => {});

    const newSocket = io('http://localhost:3001', {
      transports: ['websocket', 'polling'],
    });

    newSocket.on('connect', () => {
      newSocket.emit('join', `mining-${sessionId}`);
    });

    newSocket.on('stats', (data: MinerStats) => {
      setStats(data);
    });

    newSocket.on('log', (data: MiningLog) => {
      setLogs(prev => [...prev.slice(-199), data]);
    });

    newSocket.on('stopped', (data) => {
      setActiveSession(null);
      setStats(null);
      fetchSessions();
    });

    newSocket.on('error', (data) => {
      console.error('Mining error:', data);
    });

    newSocket.on('status', (data) => {
      setActiveSession(prev => prev ? { ...prev, ...data } : null);
    });

    setSocket(newSocket);
  }, [socket, fetchSessions]);

  const disconnect = useCallback(() => {
    if (socket) {
      socket.disconnect();
      setSocket(null);
    }
  }, [socket]);

  const selectSession = useCallback((sessionId: string | null) => {
    pinnedSessionIdRef.current = sessionId;
    setUrlSessionId(sessionId);
    setStats(null);
    setLogs([]);
    if (!sessionId) {
      disconnect();
      setActiveSession(null);
      return;
    }
    const found = sessions.find(s => s.id === sessionId) || null;
    setActiveSession(found);
    if (found?.status === 'ACTIVE') {
      connect(sessionId);
    } else {
      disconnect();
    }
  }, [sessions, connect, disconnect]);

  useEffect(() => {
    if (activeSession?.status === 'ACTIVE' && !socket) {
      connect(activeSession.id);
    }
  }, [activeSession?.id, activeSession?.status, socket, connect]);

  const startMining = async (sessionId: string) => {
    setLoading(true);
    try {
      const res = await fetch('/api/backend/mining/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.message || 'Failed to start mining');
      }
      pinnedSessionIdRef.current = sessionId;
      setUrlSessionId(sessionId);
      connect(sessionId);
      await fetchSessions();
    } catch (err) {
      console.error('Start mining error:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const stopMining = async (sessionId: string) => {
    setLoading(true);
    try {
      const res = await fetch('/api/backend/mining/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
      if (res.ok) {
        disconnect();
        setActiveSession(null);
        setStats(null);
        await fetchSessions();
      }
    } catch (err) {
      console.error('Stop mining error:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SessionContext.Provider value={{
      sessions,
      activeSession,
      stats,
      logs,
      loading,
      socket,
      connect,
      disconnect,
      selectSession,
      startMining,
      stopMining,
      refreshSessions: fetchSessions,
    }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('useSession must be used within SessionProvider');
  }
  return context;
}