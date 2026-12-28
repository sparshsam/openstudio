import { useEffect, useState } from 'react';
import { api } from '../api.ts';
import type { AppData } from '../types.ts';
import { Button } from '@openstudio/ui-kit';

const NAV: { hash: string; label: string }[] = [
  { hash: '#/', label: 'Floor' },
  { hash: '#/projects', label: 'Projects' },
  { hash: '#/approvals', label: 'Call sheet' },
  { hash: '#/ledger', label: 'Ledger' },
  { hash: '#/settings', label: 'Settings' },
];

export function Header({
  route,
  data,
  wsConnected,
  onRefresh,
  notify,
}: {
  route: string;
  data: AppData;
  wsConnected: boolean;
  onRefresh: () => Promise<void>;
  notify: (message: string | null) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [light, setLight] = useState(() => document.documentElement.classList.contains('light'));
  const pendingApprovals = data.approvals.filter((a) => a.status === 'pending').length;

  useEffect(() => {
    if (!confirming) return;
    const t = window.setTimeout(() => setConfirming(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirming]);

  async function toggleTheme() {
    const next = !light;
    setLight(next);
    document.documentElement.classList.toggle('light', next);
    try {
      localStorage.setItem('openstudio-theme', next ? 'light' : 'dark');
    } catch {
      /* ignore */
    }
  }

  async function halt() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    try {
      const res = await api.post<{ stoppedRuns: number }>('/v1/control/halt', { reason: 'Operator emergency stop (UI)' });
      notify(`Engine halted. Stopped runs: ${res.stoppedRuns}. Pending approvals were auto-denied.`);
      await onRefresh();
    } catch (err) {
      notify((err as Error).message);
    }
  }

  async function resume() {
    try {
      await api.post('/v1/control/resume');
      notify('Engine resumed.');
      await onRefresh();
    } catch (err) {
      notify((err as Error).message);
    }
  }

  return (
    <header className="site-header">
      <div className="header-inner">
        <button className="wordmark" onClick={() => (location.hash = '#/')} aria-label="Kovina — OpenStudio floor">
          KOVINA
        </button>
        <nav className="nav" aria-label="Primary">
          {NAV.map((item) => {
            const active = route === item.hash.replace(/^#\/?/, '').replace(/\/$/, '') || (item.hash === '#/' && route === '');
            return (
              <a
                key={item.hash}
                href={item.hash}
                className={`nav-item ${active ? 'nav-item-active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                {item.label}
                {item.label === 'Call sheet' && pendingApprovals > 0 ? (
                  <span className="nav-badge" aria-label={`${pendingApprovals} pending`}>
                    {pendingApprovals}
                  </span>
                ) : null}
              </a>
            );
          })}
        </nav>
        <div className="header-actions">
          <span
            className={`conn ${wsConnected ? 'conn-ok' : 'conn-down'}`}
            role="status"
            title={wsConnected ? 'Connected to the local engine' : 'Engine unreachable — data may be stale'}
          >
            <span className="conn-dot" aria-hidden="true" />
            {wsConnected ? 'Live' : 'Disconnected'}
          </span>
          {data.state.halted ? (
            <Button variant="primary" onClick={() => void resume()}>
              Resume engine
            </Button>
          ) : (
            <Button variant="danger" onClick={() => void halt()} aria-label="Emergency stop">
              {confirming ? 'Confirm Stop — halt everything' : 'Stop'}
            </Button>
          )}
          <button className="theme-toggle" onClick={() => void toggleTheme()} aria-label="Toggle light and dark theme">
            {light ? 'Dark' : 'Light'}
          </button>
        </div>
      </div>
    </header>
  );
}
