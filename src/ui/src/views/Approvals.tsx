import { useState } from 'react';
import { api } from '../api.ts';
import type { Approval, ViewProps } from '../types.ts';
import { Button, StatusText } from '@openstudio/ui-kit';

export function Approvals({ data, refresh, runAction }: ViewProps) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const pending = data.approvals
    .filter((a) => a.status === 'pending')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const history = data.approvals.filter((a) => a.status !== 'pending').slice(0, 100);

  async function decide(a: Approval, decision: 'approve' | 'deny') {
    const res = await runAction(() => api.post(`/v1/approvals/${a.id}/decide`, { decision, note: notes[a.id] || undefined }));
    if (res !== undefined) await refresh();
  }

  return (
    <div>
      <section className="hero hero-compact">
        <p className="eyebrow">Call sheet</p>
        <h1 className="hero-title">Decisions, in the open.</h1>
        <p className="lede">
          Every privileged action — commands outside the allowlist, pushes, deploys, snapshot commits — waits here for your
          decision. Gates fail closed.
        </p>
      </section>

      <section className="section-tight">
        <p className="eyebrow">Waiting on you · {pending.length}</p>
        {pending.length === 0 ? (
          <p className="empty-state">Nothing pending — the studio is clear.</p>
        ) : (
          <div className="list">
            {pending.map((a) => (
              <div key={a.id} className="approval-card">
                <div className="approval-head">
                  <div>
                    <StatusText tone={a.risk === 'high' ? 'error' : 'accent'}>RISK {a.risk.toUpperCase()}</StatusText>
                    <h3 className="approval-title">{a.summary}</h3>
                    <p className="fine-print">
                      {a.actionType} · requested {new Date(a.createdAt).toLocaleString()}
                      {a.expiresAt ? ` · expires ${new Date(a.expiresAt).toLocaleTimeString()}` : ''}
                      {a.runId ? ` · run ${a.runId.slice(0, 8)}` : ''}
                      {a.agentId ? ` · agent ${data.agents.find((x) => x.id === a.agentId)?.name ?? a.agentId.slice(0, 8)}` : ''}
                    </p>
                  </div>
                  <div className="row-actions">
                    <Button variant="primary" onClick={() => void decide(a, 'approve')}>
                      Approve
                    </Button>
                    <Button variant="danger" onClick={() => void decide(a, 'deny')}>
                      Deny
                    </Button>
                  </div>
                </div>
                <pre className="json-box" aria-label="Request details">
                  {JSON.stringify(a.request, null, 2)}
                </pre>
                <label className="field-group">
                  <span className="meta-label">Decision note (optional)</span>
                  <input
                    className="field"
                    value={notes[a.id] ?? ''}
                    onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })}
                    placeholder="Recorded with the decision in the audit trail"
                  />
                </label>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="section-tight">
        <p className="eyebrow">History</p>
        <h2 className="section-title">Decisions</h2>
        {history.length === 0 ? (
          <p className="empty-state">No decisions recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Action</th>
                  <th>Summary</th>
                  <th>Decided by</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {history.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <StatusText tone={a.status === 'approved' ? 'accent' : a.status === 'denied' || a.status === 'auto_denied' ? 'error' : 'muted'}>
                        {a.status.replace(/_/g, ' ').toUpperCase()}
                      </StatusText>
                    </td>
                    <td>{a.actionType}</td>
                    <td>
                      {a.summary}
                      {a.note ? <div className="fine-print">“{a.note}”</div> : null}
                    </td>
                    <td>{a.decidedBy ?? '—'}</td>
                    <td className="fine-print">{a.decidedAt ? new Date(a.decidedAt).toLocaleString() : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
