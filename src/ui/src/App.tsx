import { useCallback, useEffect, useRef, useState } from 'react';
import { checkSession, fetchAdapters, fetchAll, ApiError } from './api.ts';
import { Header } from './components/Header.tsx';
import { Floor } from './views/Floor.tsx';
import { Workstation } from './views/Workstation.tsx';
import { Projects } from './views/Projects.tsx';
import { Approvals } from './views/Approvals.tsx';
import { Ledger } from './views/Ledger.tsx';
import { Settings } from './views/Settings.tsx';
import { Pairing } from './views/Pairing.tsx';
import type { AdapterInfo, AppData, EventEnvelope, ViewProps } from './types.ts';

function parseRoute(): string {
  const hash = location.hash.replace(/^#\/?/, '');
  return hash.replace(/\/$/, '');
}

export default function App() {
  const [auth, setAuth] = useState<'loading' | 'locked' | 'ok'>('loading');
  const [data, setData] = useState<AppData | null>(null);
  const [adapters, setAdapters] = useState<AdapterInfo[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [route, setRoute] = useState<string>(() => parseRoute());
  const wsSeqRef = useRef(0);
  const wsConnectedRef = useRef(false);
  const refreshTimer = useRef<number | null>(null);
  const flashTimer = useRef<number | null>(null);

  const notify = useCallback((message: string | null) => {
    setFlash(message);
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    if (message) {
      flashTimer.current = window.setTimeout(() => setFlash(null), 9000);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await fetchAll();
      setData(next);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuth('locked');
        setData(null);
      } else {
        notify((err as Error).message);
      }
    }
  }, [notify]);

  const refreshAdapters = useCallback(async () => {
    try {
      setAdapters(await fetchAdapters());
    } catch {
      /* adapters list is best-effort here; surfaced by engine status */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const ok = await checkSession();
        if (cancelled) return;
        setAuth(ok ? 'ok' : 'locked');
        if (ok) {
          await refresh();
          if (!cancelled) void refreshAdapters();
        }
      } catch {
        if (!cancelled) setAuth('locked');
      }
    })();
    const onHash = () => setRoute(parseRoute());
    window.addEventListener('hashchange', onHash);
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', onHash);
    };
  }, [refresh, refreshAdapters]);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) return;
    refreshTimer.current = window.setTimeout(() => {
      refreshTimer.current = null;
      void refresh();
    }, 180);
  }, [refresh]);

  useEffect(() => {
    if (auth !== 'ok') return;
    let closed = false;
    let ws: WebSocket | null = null;
    let reconnect: number | null = null;
    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/v1/events?sinceSeq=${wsSeqRef.current}`);
      ws.onopen = () => {
        setWsConnected(true);
        wsConnectedRef.current = true;
      };
      ws.onclose = () => {
        setWsConnected(false);
        wsConnectedRef.current = false;
        if (!closed) reconnect = window.setTimeout(connect, 1500);
      };
      ws.onerror = () => {
        /* onclose handles reconnect */
      };
      ws.onmessage = (ev) => {
        try {
          const event = JSON.parse(String(ev.data)) as EventEnvelope;
          if (typeof event.seq === 'number' && event.seq > wsSeqRef.current) wsSeqRef.current = event.seq;
          if (event.type === 'terminal.data') return;
          scheduleRefresh();
        } catch {
          /* ignore malformed */
        }
      };
    };
    connect();
    const poll = window.setInterval(() => {
      if (!wsConnectedRef.current) void refresh();
    }, 5000);
    return () => {
      closed = true;
      window.clearInterval(poll);
      if (reconnect) window.clearTimeout(reconnect);
      ws?.close();
    };
  }, [auth, refresh, scheduleRefresh]);

  const runAction = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await fn();
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setAuth('locked');
        } else {
          notify((err as Error).message);
        }
        return undefined;
      }
    },
    [notify],
  );

  if (auth === 'loading') {
    return (
      <main className="pairing">
        <p className="eyebrow">OpenStudio</p>
        <p className="text-pulse">Connecting to the local engine…</p>
      </main>
    );
  }

  if (auth === 'locked') {
    return (
      <Pairing
        onPaired={() => {
          setAuth('ok');
          wsSeqRef.current = 0;
          void refresh().then(() => refreshAdapters());
        }}
      />
    );
  }

  if (!data) {
    return (
      <main className="pairing">
        <p className="eyebrow">OpenStudio</p>
        <p className="text-pulse">Loading the studio…</p>
      </main>
    );
  }

  const props: ViewProps = {
    data,
    adapters,
    refresh,
    refreshAdapters,
    runAction,
    notify,
    navigate: (hash: string) => {
      location.hash = hash;
    },
  };

  let view;
  if (route === 'projects') view = <Projects {...props} />;
  else if (route === 'approvals') view = <Approvals {...props} />;
  else if (route === 'ledger') view = <Ledger {...props} />;
  else if (route === 'settings') view = <Settings {...props} />;
  else if (route.startsWith('workstation/')) view = <Workstation {...props} agentId={route.slice('workstation/'.length)} />;
  else view = <Floor {...props} />;

  return (
    <div className="app-shell">
      <Header route={route} data={data} wsConnected={wsConnected} onRefresh={refresh} notify={notify} />
      {flash ? (
        <div className="flash" role="status">
          <span>{flash}</span>
          <button className="flash-close" onClick={() => setFlash(null)} aria-label="Dismiss message">
            ×
          </button>
        </div>
      ) : null}
      {!wsConnected ? (
        <div className="banner banner-warn banner-connection" role="status">
          Engine unreachable or reconnecting — displayed data may be stale. Actions will fail until the local daemon is back.
        </div>
      ) : null}
      <main className="page">{view}</main>
      <footer className="site-footer">
        <span>Forged tools for everyday life.</span>
        <span className="fine-print">OpenStudio · local-first · no telemetry · data stays on this machine</span>
      </footer>
    </div>
  );
}
