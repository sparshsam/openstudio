import { useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import type { ViewProps } from '../types.ts';
import { TERMINAL_RUN_STATUSES } from '../types.ts';
import { Button, Input, Label, Select, StatusText, TextArea } from '@openstudio/ui-kit';

export function Projects({ data, refresh, runAction, notify, navigate }: ViewProps) {
  const [workspaceId, setWorkspaceId] = useState<string>(data.workspaces[0]?.id ?? '');
  const [wsPath, setWsPath] = useState('');
  const [wsName, setWsName] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignee, setAssignee] = useState('');
  const [dependsOn, setDependsOn] = useState('');
  const [budget, setBudget] = useState('');
  const [knowledgeTitle, setKnowledgeTitle] = useState('');
  const [knowledgeBody, setKnowledgeBody] = useState('');

  const effectiveWorkspaceId = data.workspaces.some((w) => w.id === workspaceId) ? workspaceId : (data.workspaces[0]?.id ?? '');
  const workspace = data.workspaces.find((w) => w.id === effectiveWorkspaceId);
  const workspaceTasks = data.tasks.filter((t) => t.workspaceId === effectiveWorkspaceId);
  const workspaceRuns = data.runs
    .filter((r) => r.workspaceId === effectiveWorkspaceId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const workspaceAgents = data.agents.filter((a) => a.workspaceIds.includes(effectiveWorkspaceId));
  const knowledge = data.knowledge.filter((k) => k.workspaceId === effectiveWorkspaceId);

  async function addWorkspace(e: FormEvent) {
    e.preventDefault();
    const ws = await runAction(() => api.post<{ id: string }>('/v1/workspaces', { repoPath: wsPath, name: wsName || undefined }));
    if (ws) {
      setWsPath('');
      setWsName('');
      setWorkspaceId(ws.id);
      notify('Workspace registered.');
      await refresh();
    }
  }

  async function addTask(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = {
      workspaceId: effectiveWorkspaceId,
      title,
      description,
      dependsOn: dependsOn ? [dependsOn] : [],
    };
    if (assignee) body.assigneeAgentId = assignee;
    if (budget.trim()) body.budgetLimitUsd = Number(budget);
    const res = await runAction(() => api.post('/v1/tasks', body));
    if (res !== undefined) {
      setTitle('');
      setDescription('');
      setDependsOn('');
      setBudget('');
      notify('Task created.');
      await refresh();
    }
  }

  async function addKnowledge(e: FormEvent) {
    e.preventDefault();
    const res = await runAction(() => api.post('/v1/knowledge', { workspaceId: effectiveWorkspaceId, title: knowledgeTitle, bodyMarkdown: knowledgeBody }));
    if (res !== undefined) {
      setKnowledgeTitle('');
      setKnowledgeBody('');
      await refresh();
    }
  }

  const activeRunForTask = (taskId: string) =>
    data.runs.find((r) => r.taskId === taskId && !TERMINAL_RUN_STATUSES.has(r.status));

  return (
    <div>
      <section className="hero hero-compact">
        <p className="eyebrow">Projects</p>
        <h1 className="hero-title">Work, in order.</h1>
        <p className="lede">Workspaces, tasks with dependencies, isolated runs and shared project knowledge.</p>
      </section>

      <section className="section-tight">
        <p className="eyebrow">Workspaces</p>
        {data.workspaces.length === 0 ? (
          <p className="empty-state">No workspaces yet. Register a local git repository below.</p>
        ) : (
          <div className="tabs" role="tablist" aria-label="Workspaces">
            {data.workspaces.map((w) => (
              <button
                key={w.id}
                role="tab"
                aria-selected={w.id === effectiveWorkspaceId}
                className={`tab ${w.id === effectiveWorkspaceId ? 'tab-active' : ''}`}
                onClick={() => setWorkspaceId(w.id)}
              >
                {w.name}
              </button>
            ))}
          </div>
        )}
        {workspace ? (
          <dl className="data-list">
            <div className="data-row">
              <dt>Repository</dt>
              <dd className="mono">{workspace.repoPath}</dd>
            </div>
            <div className="data-row">
              <dt>Default branch</dt>
              <dd className="mono">{workspace.defaultBranch}</dd>
            </div>
            <div className="data-row">
              <dt>Sandbox</dt>
              <dd>
                {workspace.allowUnsandboxed
                  ? 'Explicit unsandboxed opt-in recorded'
                  : data.state.sandbox.tier === 'none'
                    ? 'T0 required — opt-in not yet granted'
                    : `OS-enforced (${data.state.sandbox.tier})`}
              </dd>
            </div>
            {workspace.allowUnsandboxed ? (
              <div className="data-row">
                <dt>Sandbox opt-in</dt>
                <dd>
                  <Button variant="ghost" onClick={() => void runAction(() => api.patch(`/v1/workspaces/${workspace.id}`, { allowUnsandboxed: false })).then(refresh)}>
                    Revoke unsandboxed opt-in
                  </Button>
                </dd>
              </div>
            ) : data.state.sandbox.tier === 'none' ? (
              <div className="data-row">
                <dt>Sandbox opt-in</dt>
                <dd>
                  <Button
                    variant="danger"
                    onClick={() =>
                      void runAction(() => api.patch(`/v1/workspaces/${workspace.id}`, { allowUnsandboxed: true })).then((res) => {
                        if (res) notify('Explicit unsandboxed opt-in recorded in the call sheet.');
                        return refresh();
                      })
                    }
                  >
                    Enable unsandboxed execution (explicit opt-in)
                  </Button>
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        <form className="form-row" onSubmit={(e) => void addWorkspace(e)}>
          <div className="field-group grow">
            <Label htmlFor="proj-repo">Add repository path</Label>
            <Input id="proj-repo" value={wsPath} onChange={(e) => setWsPath(e.target.value)} placeholder="/home/you/repos/project" required />
          </div>
          <div className="field-group">
            <Label htmlFor="proj-name">Name</Label>
            <Input id="proj-name" value={wsName} onChange={(e) => setWsName(e.target.value)} placeholder="optional" />
          </div>
          <Button variant="secondary" type="submit">
            Register
          </Button>
        </form>
      </section>

      {workspace ? (
        <>
          <section className="section-tight">
            <p className="eyebrow">Tasks</p>
            <h2 className="section-title">Task board</h2>
            {workspaceTasks.length === 0 ? (
              <p className="empty-state">No tasks yet — add the first one below.</p>
            ) : (
              <div className="list">
                {workspaceTasks.map((task) => {
                  const active = activeRunForTask(task.id);
                  const depsMet = task.dependsOn.every((depId) => data.tasks.find((t) => t.id === depId)?.status === 'done');
                  return (
                    <div key={task.id} className="list-row task-row">
                      <div className="grow">
                        <p className="row-title">{task.title}</p>
                        <p className="fine-print">
                          <StatusText
                            tone={
                              task.status === 'done' || task.status === 'review'
                                ? 'accent'
                                : ['failed', 'cancelled'].includes(task.status)
                                  ? 'error'
                                  : 'neutral'
                            }
                          >
                            {task.status.replace(/_/g, ' ').toUpperCase()}
                          </StatusText>{' '}
                          {task.description ? `· ${task.description.slice(0, 140)}` : ''}
                          {task.dependsOn.length ? ` · depends on ${task.dependsOn.map((d) => data.tasks.find((t) => t.id === d)?.title ?? d).join(', ')}` : ''}
                          {task.budgetLimitUsd !== undefined ? ` · budget $${task.budgetLimitUsd}` : ''}
                        </p>
                      </div>
                      <div className="row-actions">
                        <Select
                          aria-label={`Assign ${task.title}`}
                          value={task.assigneeAgentId ?? ''}
                          onChange={(e) => {
                            if (e.target.value) void runAction(() => api.post(`/v1/tasks/${task.id}/assign`, { agentId: e.target.value })).then(refresh);
                          }}
                        >
                          <option value="">Unassigned</option>
                          {workspaceAgents.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </Select>
                        {task.status === 'review' ? (
                          <Button variant="primary" onClick={() => void runAction(() => api.patch(`/v1/tasks/${task.id}`, { status: 'done' })).then(refresh)}>
                            Mark done
                          </Button>
                        ) : null}
                        <Button
                          variant="secondary"
                          disabled={!!active || !task.assigneeAgentId || ['done', 'cancelled'].includes(task.status) || !depsMet}
                          title={depsMet ? undefined : 'Waiting for dependencies to be done'}
                          onClick={() =>
                            void runAction(() => api.post('/v1/runs', { taskId: task.id })).then((res) => {
                              if (res) notify('Run dispatched.');
                              return refresh();
                            })
                          }
                        >
                          {active ? 'Running…' : depsMet ? 'Dispatch' : 'Blocked'}
                        </Button>
                        {!['done', 'cancelled'].includes(task.status) ? (
                          <Button variant="ghost" onClick={() => void runAction(() => api.post(`/v1/tasks/${task.id}/cancel`)).then(refresh)}>
                            Cancel
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <form className="stack form-section" onSubmit={(e) => void addTask(e)}>
              <p className="meta-label">New task</p>
              <div className="form-grid">
                <div className="field-group">
                  <Label htmlFor="task-title">Title</Label>
                  <Input id="task-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
                </div>
                <div className="field-group">
                  <Label htmlFor="task-assignee">Assign to</Label>
                  <Select id="task-assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                    <option value="">Unassigned</option>
                    {workspaceAgents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="field-group">
                  <Label htmlFor="task-dep">Depends on (stacked branch)</Label>
                  <Select id="task-dep" value={dependsOn} onChange={(e) => setDependsOn(e.target.value)}>
                    <option value="">None</option>
                    {workspaceTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="field-group">
                  <Label htmlFor="task-budget">Task budget USD (optional)</Label>
                  <Input id="task-budget" type="number" min="0" step="0.01" value={budget} onChange={(e) => setBudget(e.target.value)} />
                </div>
              </div>
              <div className="field-group">
                <Label htmlFor="task-desc">Description</Label>
                <TextArea id="task-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              <div className="form-actions">
                <Button variant="primary" type="submit" disabled={!title.trim()}>
                  Create task
                </Button>
              </div>
            </form>
          </section>

          <section className="section-tight">
            <p className="eyebrow">Runs</p>
            <h2 className="section-title">Worktrees &amp; branches</h2>
            {workspaceRuns.length === 0 ? (
              <p className="empty-state">No runs yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Task</th>
                      <th>Branch / base</th>
                      <th>Sandbox</th>
                      <th>Cost</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workspaceRuns.slice(0, 30).map((run) => {
                      const task = data.tasks.find((t) => t.id === run.taskId);
                      const agent = data.agents.find((a) => a.id === run.agentId);
                      const active = !TERMINAL_RUN_STATUSES.has(run.status);
                      return (
                        <tr key={run.id}>
                          <td>
                            <StatusText
                              tone={
                                run.status === 'completed'
                                  ? 'accent'
                                  : ['failed', 'interrupted', 'halted', 'budget_stopped', 'cancelled'].includes(run.status)
                                    ? 'error'
                                    : 'neutral'
                              }
                            >
                              {run.status.replace(/_/g, ' ').toUpperCase()}
                            </StatusText>
                          </td>
                          <td>
                            {task?.title ?? run.taskId}
                            <div className="fine-print">{agent?.name ?? run.agentId}</div>
                          </td>
                          <td className="mono">
                            {run.branch}
                            <div className="fine-print">from {run.baseRef}</div>
                          </td>
                          <td>{run.sandboxTier}</td>
                          <td className="mono">${run.costUsd.toFixed(4)}</td>
                          <td className="row-actions">
                            <Button variant="ghost" onClick={() => agent && navigate(`#/workstation/${agent.id}`)}>
                              Open
                            </Button>
                            {active ? (
                              <Button variant="danger" onClick={() => void runAction(() => api.post(`/v1/runs/${run.id}/stop`)).then(refresh)}>
                                Stop
                              </Button>
                            ) : null}
                            {run.status === 'needs_commit' ? (
                              <Button
                                variant="secondary"
                                onClick={() =>
                                  void runAction(() => api.post(`/v1/runs/${run.id}/snapshot-commit`)).then((res) => {
                                    if (res) notify('Snapshot commit requested — approve in the call sheet.');
                                    return refresh();
                                  })
                                }
                              >
                                Snapshot commit
                              </Button>
                            ) : null}
                            {['interrupted', 'needs_attention'].includes(run.status) ? (
                              <Button variant="secondary" onClick={() => void runAction(() => api.post(`/v1/runs/${run.id}/recover`, { action: 'resume' })).then(refresh)}>
                                Resume
                              </Button>
                            ) : null}
                            {['interrupted', 'needs_attention', 'needs_commit'].includes(run.status) ? (
                              <Button variant="ghost" onClick={() => void runAction(() => api.post(`/v1/runs/${run.id}/recover`, { action: 'cancel' })).then(refresh)}>
                                Cancel
                              </Button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="section-tight">
            <p className="eyebrow">Shared knowledge</p>
            <h2 className="section-title">Project context</h2>
            {knowledge.length === 0 ? (
              <p className="empty-state">No knowledge entries yet. Accepted entries are injected into each run’s context bundle.</p>
            ) : (
              <div className="list">
                {knowledge.map((k) => (
                  <div key={k.id} className="list-row">
                    <div className="grow">
                      <p className="row-title">
                        {k.title} {k.status === 'draft' ? <span className="fine-print">(draft from {k.createdBy})</span> : null}
                      </p>
                      <p className="fine-print">{k.bodyMarkdown.slice(0, 220)}</p>
                    </div>
                    <div className="row-actions">
                      {k.status === 'draft' ? (
                        <Button variant="primary" onClick={() => void runAction(() => api.patch(`/v1/knowledge/${k.id}`, { status: 'accepted' })).then(refresh)}>
                          Accept
                        </Button>
                      ) : null}
                      <Button variant="ghost" onClick={() => void runAction(() => api.del(`/v1/knowledge/${k.id}`)).then(refresh)}>
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <form className="stack form-section" onSubmit={(e) => void addKnowledge(e)}>
              <div className="form-grid">
                <div className="field-group">
                  <Label htmlFor="k-title">Title</Label>
                  <Input id="k-title" value={knowledgeTitle} onChange={(e) => setKnowledgeTitle(e.target.value)} required />
                </div>
              </div>
              <div className="field-group">
                <Label htmlFor="k-body">Content (markdown)</Label>
                <TextArea id="k-body" rows={2} value={knowledgeBody} onChange={(e) => setKnowledgeBody(e.target.value)} required />
              </div>
              <div className="form-actions">
                <Button variant="secondary" type="submit">
                  Add knowledge
                </Button>
              </div>
            </form>
          </section>
        </>
      ) : null}
    </div>
  );
}
