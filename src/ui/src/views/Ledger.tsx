import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import type { ViewProps } from '../types.ts';
import { Button, Input, Label, Select, StatusText, TextArea } from '@openstudio/ui-kit';

export function Ledger({ data, refresh, runAction, notify }: ViewProps) {
  const [scope, setScope] = useState('global');
  const [scopeId, setScopeId] = useState('');
  const [windowKind, setWindowKind] = useState('month');
  const [limitUsd, setLimitUsd] = useState('100');
  const [pricingText, setPricingText] = useState(() => JSON.stringify(data.pricing ?? {}, null, 2));
  useEffect(() => {
    setPricingText(JSON.stringify(data.pricing ?? {}, null, 2));
  }, [JSON.stringify(data.pricing)]);
  const summary = data.ledgerSummary;

  async function savePricing() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(pricingText);
    } catch {
      notify('Pricing must be valid JSON.');
      return;
    }
    const res = await runAction(() => api.put('/v1/pricing', { pricing: parsed }));
    if (res !== undefined) {
      notify('Pricing table saved. Costs without a harness-reported price are marked “estimated”.');
      await refresh();
    }
  }
  const budgetStatus = new Map(summary.budgets.map((b) => [b.budget.id, b]));

  async function addBudget(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = {
      scope,
      window: windowKind,
      limitUsd: Number(limitUsd),
      actionOnBreach: 'stop',
    };
    if (scopeId.trim()) body.scopeId = scopeId.trim();
    const res = await runAction(() => api.post('/v1/budgets', body));
    if (res !== undefined) {
      setScopeId('');
      notify('Budget created.');
      await refresh();
    }
  }

  async function createDefaults() {
    const defaults = [
      { scope: 'run', window: 'run', limitUsd: 5, actionOnBreach: 'stop' },
      { scope: 'agent', window: 'day', limitUsd: 20, actionOnBreach: 'stop' },
      { scope: 'global', window: 'month', limitUsd: 100, actionOnBreach: 'stop' },
    ];
    const res = await runAction(async () => {
      for (const b of defaults) await api.post('/v1/budgets', b);
      return true;
    });
    if (res) {
      notify('Conservative default budgets created (edit them any time).');
      await refresh();
    }
  }

  return (
    <div>
      <section className="hero hero-compact">
        <p className="eyebrow">Ledger</p>
        <h1 className="hero-title">What this costs.</h1>
        <p className="lede">
          Usage arrives from harnesses after each turn — costs flagged “estimated” are our calculation, not a provider bill.
          Budgets are guardrails: a hard breach stops the run immediately and blocks further dispatch.
        </p>
      </section>

      <section className="stats-row" aria-label="Spend summary">
        <div className="stat">
          <p className="meta-label">Total spend</p>
          <p className="stat-number">${summary.totalCostUsd.toFixed(4)}</p>
        </div>
        <div className="stat">
          <p className="meta-label">Tokens in / out</p>
          <p className="stat-number">
            {summary.totalInputTokens.toLocaleString()} / {summary.totalOutputTokens.toLocaleString()}
          </p>
        </div>
        <div className="stat">
          <p className="meta-label">Ledger entries</p>
          <p className="stat-number">{summary.entryCount}</p>
        </div>
      </section>

      <section className="section-tight">
        <div className="section-head">
          <div>
            <p className="eyebrow">Guardrails</p>
            <h2 className="section-title">Budgets</h2>
          </div>
          {data.budgets.length === 0 ? (
            <Button variant="primary" onClick={() => void createDefaults()}>
              Create safe defaults
            </Button>
          ) : null}
        </div>
        {data.budgets.length === 0 ? (
          <p className="empty-state">No budgets yet. Add one below, or start with safe defaults ($5/run, $20/agent/day, $100/month).</p>
        ) : (
          <div className="list">
            {data.budgets.map((budget) => {
              const status = budgetStatus.get(budget.id);
              return (
                <div key={budget.id} className="list-row">
                  <div className="grow">
                    <p className="row-title">
                      {budget.scope}
                      {budget.scopeId ? `:${budget.scopeId.slice(0, 8)}` : ''} · {budget.window} · ${budget.limitUsd.toFixed(2)}
                    </p>
                    <p className="fine-print">
                      spent ${Number(status?.spentUsd ?? 0).toFixed(4)} ·{' '}
                      <StatusText tone={status?.level === 'breach' ? 'error' : status?.level === 'threshold' ? 'accent' : 'muted'}>
                        {String(status?.level ?? 'ok').toUpperCase()}
                      </StatusText>{' '}
                      · on breach: {budget.actionOnBreach}
                    </p>
                  </div>
                  <div className="row-actions">
                    <Button variant="ghost" onClick={() => void runAction(() => api.del(`/v1/budgets/${budget.id}`)).then(refresh)}>
                      Delete
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <form className="form-row form-section" onSubmit={(e) => void addBudget(e)}>
          <div className="field-group">
            <Label htmlFor="budget-scope">Scope</Label>
            <Select id="budget-scope" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="global">global</option>
              <option value="agent">agent</option>
              <option value="workspace">workspace</option>
              <option value="task">task</option>
              <option value="run">run</option>
            </Select>
          </div>
          <div className="field-group">
            <Label htmlFor="budget-scope-id">Scope id (optional)</Label>
            <Input id="budget-scope-id" value={scopeId} onChange={(e) => setScopeId(e.target.value)} placeholder={scope === 'global' ? '—' : 'blank = all'} />
          </div>
          <div className="field-group">
            <Label htmlFor="budget-window">Window</Label>
            <Select id="budget-window" value={windowKind} onChange={(e) => setWindowKind(e.target.value)}>
              <option value="run">run</option>
              <option value="day">day (rolling 24h)</option>
              <option value="month">month (UTC)</option>
              <option value="total">total</option>
            </Select>
          </div>
          <div className="field-group">
            <Label htmlFor="budget-limit">Limit USD</Label>
            <Input id="budget-limit" type="number" min="0" step="0.01" value={limitUsd} onChange={(e) => setLimitUsd(e.target.value)} required />
          </div>
          <Button variant="secondary" type="submit">
            Add budget
          </Button>
        </form>
      </section>

      <section className="section-tight">
        <div className="two-col">
          <div>
            <p className="eyebrow">By agent</p>
            <table className="table">
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Cost</th>
                </tr>
              </thead>
              <tbody>
                {summary.byAgent.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="fine-print">
                      No usage recorded yet.
                    </td>
                  </tr>
                ) : (
                  summary.byAgent.map((a) => (
                    <tr key={a.agentId}>
                      <td>{data.agents.find((x) => x.id === a.agentId)?.name ?? a.agentId.slice(0, 8)}</td>
                      <td className="mono">${a.costUsd.toFixed(4)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div>
            <p className="eyebrow">By day</p>
            <table className="table">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Cost</th>
                </tr>
              </thead>
              <tbody>
                {summary.byDay.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="fine-print">
                      No usage recorded yet.
                    </td>
                  </tr>
                ) : (
                  summary.byDay.map((d) => (
                    <tr key={d.day}>
                      <td className="mono">{d.day}</td>
                      <td className="mono">${d.costUsd.toFixed(4)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section-tight">
        <p className="eyebrow">Local accounting</p>
        <h2 className="section-title">Pricing table</h2>
        <p className="fine-print">
          USD per 1M tokens keyed by model name, plus an optional <code>default</code> row. Used only when a harness reports
          tokens without a cost; those entries are marked <strong>estimated</strong>, never presented as a provider bill.
        </p>
        <div className="stack form-section">
          <TextArea
            aria-label="Pricing table JSON"
            className="mono"
            rows={6}
            value={pricingText}
            onChange={(e) => setPricingText(e.target.value)}
          />
          <div className="row-actions">
            <Button variant="secondary" onClick={() => void savePricing()}>
              Save pricing
            </Button>
          </div>
        </div>
      </section>

      <section className="section-tight">
        <p className="eyebrow">Recent entries</p>
        <h2 className="section-title">Usage log</h2>
        {data.ledger.length === 0 ? (
          <p className="empty-state">No usage recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Agent</th>
                  <th>Model</th>
                  <th>Tokens in / out</th>
                  <th>Cost</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {data.ledger.slice(0, 50).map((entry) => (
                  <tr key={entry.id}>
                    <td className="fine-print">{new Date(entry.ts).toLocaleString()}</td>
                    <td>{data.agents.find((a) => a.id === entry.agentId)?.name ?? entry.agentId.slice(0, 8)}</td>
                    <td className="mono">{entry.model ?? '—'}</td>
                    <td className="mono">
                      {entry.inputTokens} / {entry.outputTokens}
                    </td>
                    <td className="mono">${entry.costUsd.toFixed(4)}</td>
                    <td>
                      <StatusText tone={entry.source === 'adapter_reported' ? 'accent' : 'muted'}>
                        {entry.source.replace('_', ' ').toUpperCase()}
                      </StatusText>
                    </td>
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
