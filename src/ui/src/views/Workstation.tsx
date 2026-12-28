import { useEffect, useState } from 'react';
import { api } from '../api.ts';
import { TerminalView } from '../components/Terminal.tsx';
import type { EventEnvelope, ViewProps } from '../types.ts';
import { TERMINAL_RUN_STATUSES } from '../types.ts';
import { Button, DataRow, Input, Select, StatusText } from '@openstudio/ui-kit';

export function Workstation({ agentId, data, refresh, runAction, navigate, notify }: ViewProps & { agentId: string }) {
  const agent = data.agents.find((a) => a.id === agentId);
  const agentRuns = data.runs.filter((r) => r.agentId === agentId).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [events, setEvents] = useState<EventEnvelope[]>([]);
  const [message, setMessage] = useState('');

  const selectedRun =
    (selectedRunId ? agentRuns.find((r) => r.id === selectedRunId) : undefined) ??
    agentRuns.find((r) => !TERMINAL_RUN_STATUSES.has(r.status)) ??
    agentRuns[0];
  const session = selectedRun ? data.sessions.find((s) => s.id === selectedRun.sessionId) : undefined;
  const live = !!selectedRun && !TERMINAL_RUN_STATUSES.has(selectedRun.status) && session?.status === 'live';
  const task = selectedRun ? data.tasks.find((t) => t.id === selectedRun.taskId) : undefined;
  const pendingApprovals = data.approvals.filter((a) => a.status === 'pending' && (!agentId || a.agentId === agentId));
  const agentCost = data.ledgerSummary.byAgent.find((a) => a.agentId === agentId)?.costUsd ?? 0;
  const activity = data.state.activity[agentId];

  useEffect(() => {
    if (!selectedRun) {
      setEvents([]);
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        const list = await api.get<EventEnvelope[]>(`/v1/events?runId=${encodeURIComponent(selectedRun.id)}&limit=300`);
        if (!cancelled) setEvents(list);
      } catch {
        /* ignore */
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [selectedRun?.id, selectedRun?.status, selectedRun?.costUsd, selectedRun?.summary, refresh]);

  if (!agent) {
    return (
      <section className="section">
        <h1 className="section-title">Agent not found</h1>
        <Button onClick={() => navigate('#/')}>Back to the floor</Button>
      </section>
    );
  }

  async function togglePause() {
    if (!agent) return;
    const next = agent.status === 'paused' ? 'idle' : 'paused';
    const res = await runAction(() => api.patch(`/v1/agents/${agentId}`, { status: next }));
    if (res !== undefined) {
      notify(next === 'paused' ? 'Agent paused — no new runs will dispatch.' : 'Agent resumed.');
      await refresh();
    }
  }

  async function sendMessage() {
    if (!message.trim()) return;
    const res = await runAction(() => api.post(`/v1/agents/${agentId}/messages`, { message }));
    if (res !== undefined) {
      setMessage('');
      await refresh();
    }
  }

  async function decide(approvalId: string, decision: 'approve' | 'deny') {
    const res = await runAction(() => api.post(`/v1/approvals/${approvalId}/decide`, { decision }));
    if (res !== undefined) await refresh();
  }

  async function runRecovery(action: 'resume' | 'cancel' | 'rerun') {
    if (!selectedRun) return;
    const res = await runAction(() => api.post(`/v1/runs/${selectedRun.id}/recover`, { action }));
    if (res !== undefined) await refresh();
  }

  return (
    <div>
      <p className="crumb">
        <a href="#/">← Floor</a>
      </p>
      <section className="hero hero-compact">
        <p className="eyebrow">
          {agent.roleTemplate} · {agent.adapterId} · {agent.model ?? 'default model'}
        </p>
        <h1 className="hero-title">{agent.name}</h1>
        <div className="hero-actions">
          <StatusText
            tone={
              agent.status === 'working' || agent.status === 'waiting_approval'
                ? 'accent'
                : agent.status === 'error'
                  ? 'error'
                  : agent.status === 'paused'
                    ? 'muted'
                    : 'neutral'
            }
          >
            {agent.status.replace(/_/g, ' ').toUpperCase()}
          </StatusText>
          {activity?.note ? <span className="activity-note">{activity.note}</span> : null}
          <Button variant="ghost" onClick={() => void togglePause()}>
            {agent.status === 'paused' ? 'Resume agent' : 'Pause agent'}
          </Button>
        </div>
        <p className="body-copy workspace-instructions">{agent.instructions}</p>
      </section>

      {pendingApprovals.length > 0 ? (
        <section className="section-tight">
          <p className="eyebrow">Waiting on you</p>
          <h2 className="section-title">Approvals</h2>
          <div className="list">
            {pendingApprovals.map((a) => (
              <div key={a.id} className="list-row approval-row">
                <div>
                  <p className="row-title">{a.summary}</p>
                  <p className="fine-print mono">
                    {a.actionType} · risk {a.risk} · expires {a.expiresAt ? new Date(a.expiresAt).toLocaleTimeString() : '—'}
                  </p>
                </div>
                <div className="row-actions">
                  <Button variant="primary" onClick={() => void decide(a.id, 'approve')}>
                    Approve
                  </Button>
                  <Button variant="danger" onClick={() => void decide(a.id, 'deny')}>
                    Deny
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="section-tight">
        <div className="section-head">
          <div>
            <p className="eyebrow">Current run</p>
            <h2 className="section-title">Workstation</h2>
          </div>
          {agentRuns.length > 0 ? (
            <div className="field-group">
              <Select
                aria-label="Select run"
                value={selectedRun?.id ?? ''}
                onChange={(e) => setSelectedRunId(e.target.value)}
              >
                {agentRuns.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.status} · {r.branch} · {new Date(r.startedAt).toLocaleString()}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
        </div>

        {selectedRun ? (
          <>
            <dl className="data-list">
              <DataRow label="Task">{task?.title ?? selectedRun.taskId}</DataRow>
              <DataRow label="Run status">
                <StatusText
                  tone={
                    selectedRun.status === 'completed'
                      ? 'accent'
                      : ['failed', 'interrupted', 'halted', 'budget_stopped'].includes(selectedRun.status)
                        ? 'error'
                        : 'neutral'
                  }
                >
                  {selectedRun.status.replace(/_/g, ' ').toUpperCase()}
                </StatusText>
              </DataRow>
              <DataRow label="Branch">{selectedRun.branch}</DataRow>
              <DataRow label="Base ref">{selectedRun.baseRef}</DataRow>
              <DataRow label="Sandbox">
                {selectedRun.sandboxTier} {selectedRun.sandboxTier === 'none' ? '(unsandboxed — explicit opt-in)' : '(OS-enforced)'}
              </DataRow>
              <DataRow label="Mode">{selectedRun.mode === 'managed' ? 'Process stream (managed)' : 'Interactive PTY'}</DataRow>
              <DataRow label="Cost">
                ${selectedRun.costUsd.toFixed(4)} · {selectedRun.inputTokens} in / {selectedRun.outputTokens} out ·{' '}
                {selectedRun.usageSource.replace(/_/g, ' ')}
              </DataRow>
              {selectedRun.commits ? <DataRow label="Commits">{selectedRun.commits}</DataRow> : null}
              {selectedRun.summary ? <DataRow label="Summary">{selectedRun.summary}</DataRow> : null}
              {selectedRun.error ? <DataRow label="Error">{selectedRun.error}</DataRow> : null}
            </dl>

            <div className="run-actions">
              {live ? (
                <Button variant="danger" onClick={() => void runAction(() => api.post(`/v1/runs/${selectedRun.id}/stop`)).then(refresh)}>
                  Stop run
                </Button>
              ) : null}
              {selectedRun.status === 'needs_commit' ? (
                <Button
                  variant="primary"
                  onClick={() =>
                    void runAction(() => api.post(`/v1/runs/${selectedRun.id}/snapshot-commit`)).then((res) => {
                      if (res) notify('Snapshot commit requested — approve it in the call sheet.');
                      return refresh();
                    })
                  }
                >
                  Request snapshot commit
                </Button>
              ) : null}
              {selectedRun.status === 'needs_attention' ? (
                <Button
                  variant="primary"
                  onClick={() => void runAction(() => api.post(`/v1/runs/${selectedRun.id}/complete`)).then(refresh)}
                >
                  Mark complete
                </Button>
              ) : null}
              {selectedRun.status === 'interrupted' && session?.adapterSessionHandle ? (
                <Button variant="primary" onClick={() => void runRecovery('resume')}>
                  Resume session
                </Button>
              ) : null}
              {['interrupted', 'needs_attention'].includes(selectedRun.status) ? (
                <Button variant="primary" onClick={() => void runRecovery('rerun')}>
                  Re-run task
                </Button>
              ) : null}
              {['interrupted', 'needs_attention', 'needs_commit'].includes(selectedRun.status) ? (
                <Button variant="ghost" onClick={() => void runRecovery('cancel')}>
                  Mark cancelled
                </Button>
              ) : null}
            </div>

            {session ? (
              <>
                <p className="meta-label terminal-label">
                  {session.mode === 'interactive' ? 'Interactive terminal (PTY)' : 'Process stream (managed mode)'} · session{' '}
                  {session.id.slice(0, 8)}
                  {live ? '' : ' · ended'}
                </p>
                <TerminalView sessionId={session.id} live={live} />
              </>
            ) : null}

            <form
              className="form-row message-row"
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
            >
              <div className="field-group grow">
                <Input
                  aria-label="Message to agent"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={live ? 'Send a message to the running agent…' : 'Agent has no live session'}
                  disabled={!live}
                />
              </div>
              <Button variant="secondary" type="submit" disabled={!live || !message.trim()}>
                Send
              </Button>
            </form>
          </>
        ) : (
          <p className="empty-state">No runs yet. Assign a task to this agent and dispatch it from Projects.</p>
        )}
      </section>

      <section className="section-tight">
        <p className="eyebrow">Activity</p>
        <h2 className="section-title">Run log</h2>
        {events.length === 0 ? (
          <p className="empty-state">No activity recorded for this run.</p>
        ) : (
          <ol className="activity-log">
            {[...events]
              .reverse()
              .filter((e) => e.type !== 'terminal.data')
              .slice(0, 80)
              .map((e) => (
                <li key={`${e.seq}-${e.ts}`} className="activity-item">
                  <span className="mono activity-time">{new Date(e.ts).toLocaleTimeString()}</span>
                  <span className="activity-type">{e.type}</span>
                  <span className="activity-detail">{summarizeEvent(e)}</span>
                </li>
              ))}
          </ol>
        )}
      </section>

      <section className="section-tight">
        <p className="eyebrow">Ledger</p>
        <p className="fine-print">Total spend for this agent: ${agentCost.toFixed(4)}. See Ledger for budgets and history.</p>
      </section>
    </div>
  );
}

function summarizeEvent(e: EventEnvelope): string {
  const d = e.data as Record<string, unknown>;
  if (e.type === 'run.output') {
    if (typeof d.text === 'string') return String(d.text).slice(0, 240);
    if (typeof d.name === 'string') return `${d.kind} ${d.name}: ${String(d.input ?? d.output ?? '').slice(0, 160)}`;
    if (typeof d.message === 'string') return String(d.message).slice(0, 240);
  }
  if (e.type === 'ledger.entry') {
    const entry = d.entry as { costUsd?: number; inputTokens?: number; outputTokens?: number } | undefined;
    return `$${Number(entry?.costUsd ?? 0).toFixed(4)} · ${entry?.inputTokens ?? 0} in / ${entry?.outputTokens ?? 0} out`;
  }
  if (e.type === 'approval.requested' || e.type === 'approval.decided') {
    const approval = d.approval as { summary?: string } | undefined;
    return String(d.summary ?? approval?.summary ?? d.status ?? '');
  }
  if (e.type === 'session.started' || e.type === 'session.ended') return String(d.sessionId ?? '');
  if (typeof d.reason === 'string') return d.reason;
  if (typeof d.error === 'string') return d.error;
  return JSON.stringify(d).slice(0, 200);
}
