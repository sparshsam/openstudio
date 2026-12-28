import { useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import type { ViewProps } from '../types.ts';
import { TERMINAL_RUN_STATUSES } from '../types.ts';
import { Button, Input, Label, Select, StatusText, TextArea } from '@openstudio/ui-kit';

function statusTone(status: string): 'accent' | 'error' | 'muted' | 'neutral' {
  if (status === 'working' || status === 'waiting_approval') return 'accent';
  if (status === 'error') return 'error';
  if (status === 'paused' || status === 'archived' || status === 'stopped') return 'muted';
  return 'neutral';
}

function statusLabel(status: string): string {
  return status.replace(/_/g, ' ').toUpperCase();
}

export function Floor({ data, adapters, refresh, runAction, navigate, notify }: ViewProps) {
  const [showAgentForm, setShowAgentForm] = useState(false);
  const [listView, setListView] = useState(false);
  const [name, setName] = useState('');
  const [roleTemplate, setRoleTemplate] = useState('implementer');
  const [adapterId, setAdapterId] = useState('claude-code');
  const [model, setModel] = useState('');
  const [instructions, setInstructions] = useState('');
  const [workspaceIds, setWorkspaceIds] = useState<string[]>(data.workspaces.map((w) => w.id));
  const [allowUnsandboxed, setAllowUnsandboxed] = useState(false);
  const [repoPath, setRepoPath] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const sandboxNone = data.state.sandbox.tier === 'none';

  const orderedAgents = [...data.agents].sort((a, b) => {
    const wa = data.layout.find((w) => w.agentId === a.id);
    const wb = data.layout.find((w) => w.agentId === b.id);
    if (wa && wb) return wa.y - wb.y || wa.x - wb.x;
    return a.createdAt.localeCompare(b.createdAt);
  });

  function activeRunFor(agentId: string) {
    return (
      data.runs.find((r) => r.agentId === agentId && !TERMINAL_RUN_STATUSES.has(r.status)) ??
      data.runs.find((r) => r.agentId === agentId)
    );
  }

  function costFor(agentId: string): number {
    return data.ledgerSummary.byAgent.find((a) => a.agentId === agentId)?.costUsd ?? 0;
  }

  async function addWorkspace(e: FormEvent) {
    e.preventDefault();
    const ws = await runAction(() => api.post<{ id: string }>('/v1/workspaces', { repoPath, name: workspaceName || undefined }));
    if (ws) {
      setRepoPath('');
      setWorkspaceName('');
      setWorkspaceIds((prev) => [...prev, ws.id]);
      notify('Workspace registered.');
      await refresh();
    }
  }

  async function createAgent(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = {
      name,
      roleTemplate,
      adapterId,
      instructions,
      workspaceIds,
    };
    if (model) body.model = model;
    if (sandboxNone) body.allowUnsandboxed = allowUnsandboxed;
    const agent = await runAction(() => api.post<{ id: string }>('/v1/agents', body));
    if (agent) {
      setName('');
      setInstructions('');
      setModel('');
      setAllowUnsandboxed(false);
      setShowAgentForm(false);
      notify('Agent created and workstation added to the floor.');
      await refresh();
      navigate(`#/workstation/${agent.id}`);
    }
  }

  function toggleWorkspace(id: string) {
    setWorkspaceIds((prev) => (prev.includes(id) ? prev.filter((w) => w !== id) : [...prev, id]));
  }

  return (
    <div>
      {data.state.halted ? (
        <div className="banner banner-error" role="alert">
          <strong>Engine halted.</strong> {data.state.haltReason ?? 'Emergency stop engaged.'} No runs can start until you press “Resume engine”.
        </div>
      ) : null}
      {sandboxNone ? (
        <div className="banner banner-warn" role="status">
          <strong>Unsandboxed environment.</strong> {data.state.sandbox.reason}. Runs on this machine use harness-cooperative
          gates only and need an explicit per-workspace or per-agent opt-in, recorded in the call sheet.
        </div>
      ) : null}

      <section className="hero">
        <p className="eyebrow">The studio floor</p>
        <h1 className="hero-title">Direct the studio.</h1>
        <p className="lede">
          {data.agents.length === 0
            ? 'No workstations yet — register a project and create your first agent to open the studio floor.'
            : `${data.agents.length} agent${data.agents.length === 1 ? '' : 's'} · ${data.state.activeRuns} active run${data.state.activeRuns === 1 ? '' : 's'} · sandbox ${data.state.sandbox.tier}`}
        </p>
        <div className="hero-actions">
          <Button variant="primary" onClick={() => setShowAgentForm((v) => !v)}>
            {showAgentForm ? 'Close agent form' : 'Create agent'}
          </Button>
          <Button variant="ghost" onClick={() => setListView((v) => !v)}>
            {listView ? 'Show floor' : 'Show list'}
          </Button>
        </div>
      </section>

      {data.workspaces.length === 0 ? (
        <section className="section onboarding">
          <p className="eyebrow">Step 1 — set the stage</p>
          <h2 className="section-title">Register your first workspace</h2>
          <p className="body-copy">
            A workspace is a local git repository. OpenStudio creates isolated worktrees for every run; your working tree stays
            untouched.
          </p>
          <form className="form-row" onSubmit={(e) => void addWorkspace(e)}>
            <div className="field-group grow">
              <Label htmlFor="ws-path">Repository path</Label>
              <Input id="ws-path" value={repoPath} onChange={(e) => setRepoPath(e.target.value)} placeholder="/home/you/repos/my-project" required />
            </div>
            <div className="field-group">
              <Label htmlFor="ws-name">Name (optional)</Label>
              <Input id="ws-name" value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} placeholder="my-project" />
            </div>
            <Button variant="primary" type="submit">
              Register workspace
            </Button>
          </form>
        </section>
      ) : null}

      {showAgentForm ? (
        <section className="section form-section">
          <p className="eyebrow">New workstation</p>
          <h2 className="section-title">Create an agent</h2>
          <form className="stack" onSubmit={(e) => void createAgent(e)}>
            <div className="form-grid">
              <div className="field-group">
                <Label htmlFor="agent-name">Name</Label>
                <Input id="agent-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Implementer" required />
              </div>
              <div className="field-group">
                <Label htmlFor="agent-template">Specialization</Label>
                <Select
                  id="agent-template"
                  value={roleTemplate}
                  onChange={(e) => {
                    setRoleTemplate(e.target.value);
                    const tpl = data.templates.find((t) => t.id === e.target.value);
                    if (tpl?.preferredAdapter && adapters.some((a) => a.id === tpl.preferredAdapter)) {
                      setAdapterId(tpl.preferredAdapter);
                    }
                  }}
                >
                  {data.templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} — {t.description.slice(0, 60)}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="field-group">
                <Label htmlFor="agent-adapter">Harness adapter</Label>
                <Select id="agent-adapter" value={adapterId} onChange={(e) => setAdapterId(e.target.value)}>
                  {adapters.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} {a.probe?.installed ? `(${a.probe.version ?? 'installed'})` : '(not detected)'}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="field-group">
                <Label htmlFor="agent-model">Model (optional)</Label>
                <Input id="agent-model" value={model} onChange={(e) => setModel(e.target.value)} placeholder="provider default" />
              </div>
            </div>
            <div className="field-group">
              <Label htmlFor="agent-instructions">Instructions (optional — role template default used if blank)</Label>
              <TextArea
                id="agent-instructions"
                rows={3}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="How this agent should work…"
              />
            </div>
            <fieldset className="fieldset">
              <legend className="meta-label">Workspaces this agent may work in</legend>
              {data.workspaces.length === 0 ? (
                <p className="fine-print">Register a workspace first.</p>
              ) : (
                <div className="checkbox-row">
                  {data.workspaces.map((w) => (
                    <label key={w.id} className="checkbox-item">
                      <input type="checkbox" checked={workspaceIds.includes(w.id)} onChange={() => toggleWorkspace(w.id)} />
                      {w.name}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
            {sandboxNone ? (
              <div className="banner banner-warn">
                <label className="checkbox-item">
                  <input type="checkbox" checked={allowUnsandboxed} onChange={(e) => setAllowUnsandboxed(e.target.checked)} />
                  I understand this machine has no OS sandbox ({data.state.sandbox.reason}) and explicitly allow this agent to run
                  unsandboxed with harness-cooperative gates only.
                </label>
              </div>
            ) : null}
            <div className="form-actions">
              <Button variant="primary" type="submit" disabled={workspaceIds.length === 0}>
                Create agent
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="section">
        {orderedAgents.length === 0 ? (
          <p className="empty-state">No workstations yet — create your first agent to open the studio floor.</p>
        ) : listView ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Status</th>
                  <th>Now</th>
                  <th>Current task</th>
                  <th>Cost</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orderedAgents.map((agent) => {
                  const run = activeRunFor(agent.id);
                  const task = run ? data.tasks.find((t) => t.id === run.taskId) : undefined;
                  const activity = data.state.activity[agent.id];
                  return (
                    <tr key={agent.id}>
                      <td>
                        <strong>{agent.name}</strong>
                        <div className="fine-print">
                          {agent.roleTemplate} · {agent.adapterId}
                        </div>
                      </td>
                      <td>
                        <StatusText tone={statusTone(agent.status)}>{statusLabel(agent.status)}</StatusText>
                      </td>
                      <td>{activity?.note || '—'}</td>
                      <td>{task ? task.title : '—'}</td>
                      <td className="mono">${costFor(agent.id).toFixed(4)}</td>
                      <td>
                        <Button variant="ghost" onClick={() => navigate(`#/workstation/${agent.id}`)}>
                          Open
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="floor-grid">
            {orderedAgents.map((agent, i) => {
              const run = activeRunFor(agent.id);
              const task = run ? data.tasks.find((t) => t.id === run.taskId) : undefined;
              const activity = data.state.activity[agent.id];
              return (
                <article key={agent.id} className={`workstation ws-align-${i % 3}`}>
                  <p className="eyebrow">
                    {agent.roleTemplate} · {agent.adapterId}
                  </p>
                  <h3 className="ws-name">{agent.name}</h3>
                  <StatusText tone={statusTone(agent.status)}>{statusLabel(agent.status)}</StatusText>
                  <p className="ws-activity">{activity?.note || (task ? task.title : 'Quiet — no work assigned.')}</p>
                  <dl className="ws-meta">
                    <div>
                      <dt>Current task</dt>
                      <dd>{task ? task.title : '—'}</dd>
                    </div>
                    <div>
                      <dt>Cost</dt>
                      <dd className="mono">${costFor(agent.id).toFixed(4)}</dd>
                    </div>
                  </dl>
                  <Button variant="primary" onClick={() => navigate(`#/workstation/${agent.id}`)}>
                    Open workstation
                  </Button>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
