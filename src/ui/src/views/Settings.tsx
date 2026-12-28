import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import type { ViewProps } from '../types.ts';
import { Button, DataRow, Input, Label, Select, StatusText, TextArea } from '@openstudio/ui-kit';

export function Settings({ data, adapters, refresh, refreshAdapters, runAction, notify }: ViewProps) {
  const [passphrase, setPassphrase] = useState('');
  const [secretRef, setSecretRef] = useState('');
  const [secretValue, setSecretValue] = useState('');
  const [providerName, setProviderName] = useState('');
  const [providerKind, setProviderKind] = useState('openrouter');
  const [providerBaseUrl, setProviderBaseUrl] = useState('');
  const [providerRef, setProviderRef] = useState('');
  const [providerModel, setProviderModel] = useState('');
  const [policyName, setPolicyName] = useState('');
  const [policyRules, setPolicyRules] = useState(
    '[\n  { "match": { "kind": "command", "argv0": ["git"], "subcommand": ["status","diff","log"] }, "action": "allow" },\n  { "match": { "kind": "command", "matchAny": "*" }, "action": "ask" }\n]',
  );
  const [githubRef, setGithubRef] = useState(data.github.credentialRef ?? '');
  const [githubConfig, setGithubConfig] = useState(JSON.stringify(data.github.config ?? {}, null, 2));
  const [vercelRef, setVercelRef] = useState(data.vercel.credentialRef ?? '');
  const [vercelConfig, setVercelConfig] = useState(JSON.stringify(data.vercel.config ?? {}, null, 2));
  const [importPath, setImportPath] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'empty'>('merge');
  const [exportPath, setExportPath] = useState<string | null>(null);
  const [probeResult, setProbeResult] = useState<string | null>(null);
  const [sessions, setSessions] = useState<{ id: string; kind: string; createdAt: string }[]>([]);

  async function loadSessions() {
    try {
      setSessions(await api.get('/v1/auth/sessions'));
    } catch {
      /* best effort */
    }
  }
  useEffect(() => {
    void loadSessions();
  }, []);

  async function revokeSession(id: string) {
    const res = await runAction(() => api.del(`/v1/auth/sessions/${encodeURIComponent(id)}`));
    if (res !== undefined) {
      notify('Session revoked.');
      await loadSessions();
      await refresh();
    }
  }

  async function unlock(e: FormEvent) {
    e.preventDefault();
    const res = await runAction(() => api.post('/v1/vault/unlock', { passphrase }));
    if (res !== undefined) {
      setPassphrase('');
      notify('Vault unlocked.');
      await refresh();
    }
  }

  async function addSecret(e: FormEvent) {
    e.preventDefault();
    const res = await runAction(() => api.put(`/v1/vault/secrets/${encodeURIComponent(secretRef)}`, { value: secretValue }));
    if (res !== undefined) {
      setSecretRef('');
      setSecretValue('');
      notify('Secret stored (write-only — only the last 4 characters are shown afterwards).');
      await refresh();
    }
  }

  async function addProvider(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = { name: providerName, kind: providerKind };
    if (providerBaseUrl) body.baseUrl = providerBaseUrl;
    if (providerRef) body.credentialRef = providerRef;
    if (providerModel) body.defaultModel = providerModel;
    const res = await runAction(() => api.post('/v1/providers', body));
    if (res !== undefined) {
      setProviderName('');
      setProviderBaseUrl('');
      setProviderRef('');
      setProviderModel('');
      await refresh();
    }
  }

  async function addPolicy(e: FormEvent) {
    e.preventDefault();
    let rules: unknown;
    try {
      rules = JSON.parse(policyRules);
    } catch {
      notify('Policy rules must be valid JSON.');
      return;
    }
    const res = await runAction(() => api.post('/v1/policies', { name: policyName, scope: 'custom', rules }));
    if (res !== undefined) {
      setPolicyName('');
      notify('Policy created.');
      await refresh();
    }
  }

  async function saveIntegration(kind: 'github' | 'vercel', credentialRef: string, configText: string) {
    let config: unknown = {};
    try {
      config = configText.trim() ? JSON.parse(configText) : {};
    } catch {
      notify('Integration config must be valid JSON.');
      return;
    }
    const res = await runAction(() => api.put(`/v1/integrations/${kind}`, { credentialRef: credentialRef || undefined, config }));
    if (res !== undefined) {
      notify(`${kind} integration saved. Mutating actions will require approval in the call sheet.`);
      await refresh();
    }
  }

  async function probeAdapter(id: string) {
    try {
      const res = await api.post<{ probe: { installed: boolean; version?: string; notes?: string } }>(`/v1/adapters/${id}/probe`);
      setProbeResult(`${id}: ${res.probe.installed ? res.probe.version ?? 'installed' : 'not installed'}${res.probe.notes ? ' — ' + res.probe.notes : ''}`);
      await refreshAdapters();
    } catch (err) {
      notify((err as Error).message);
    }
  }

  async function doExport() {
    const res = await runAction(() => api.post<{ dirPath: string }>('/v1/export'));
    if (res) setExportPath(res.dirPath);
  }

  async function doImport(e: FormEvent) {
    e.preventDefault();
    const res = await runAction(() => api.post('/v1/import', { dirPath: importPath, mode: importMode }));
    if (res !== undefined) {
      notify('Import complete.');
      setImportPath('');
      await refresh();
    }
  }

  return (
    <div>
      <section className="hero hero-compact">
        <p className="eyebrow">Settings</p>
        <h1 className="hero-title">The control room.</h1>
        <p className="lede">Credentials, providers, policies, integrations, adapters and your data. Everything is local.</p>
      </section>

      <section className="section-tight">
        <p className="eyebrow">Engine</p>
        <h2 className="section-title">Runtime</h2>
        <dl className="data-list">
          <DataRow label="State">{data.state.halted ? `HALTED — ${data.state.haltReason ?? ''}` : 'Running'}</DataRow>
          <DataRow label="Sandbox">
            {data.state.sandbox.tier} — {data.state.sandbox.reason}
          </DataRow>
          <DataRow label="Platform">{data.state.platform}</DataRow>
          <DataRow label="Vault">
            <StatusText tone={data.state.vaultLocked ? 'error' : 'accent'}>{data.state.vaultLocked ? 'LOCKED' : 'UNLOCKED'}</StatusText>
          </DataRow>
        </dl>
        {data.state.vaultLocked ? (
          <form className="form-row form-section" onSubmit={(e) => void unlock(e)}>
            <div className="field-group grow">
              <Label htmlFor="vault-pass">Vault passphrase (unlocks or initializes the encrypted vault)</Label>
              <Input id="vault-pass" type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} required autoComplete="off" />
            </div>
            <Button variant="primary" type="submit">
              Unlock vault
            </Button>
          </form>
        ) : null}
      </section>

      <section className="section-tight">
        <p className="eyebrow">Credentials</p>
        <h2 className="section-title">Vault secrets</h2>
        <p className="fine-print">
          Secrets are encrypted at rest with AES-256-GCM and are write-only: only the reference name and last 4 characters are
          ever shown. They are injected into the environment of the specific run that needs them and redacted from logs.
        </p>
        {data.secrets.length === 0 ? (
          <p className="empty-state">No secrets stored.</p>
        ) : (
          <div className="list">
            {data.secrets.map((s) => (
              <div key={s.ref} className="list-row">
                <div className="grow">
                  <p className="row-title mono">{s.ref}</p>
                  <p className="fine-print">
                    ••••{s.last4} · updated {new Date(s.updatedAt).toLocaleString()}
                  </p>
                </div>
                <Button variant="ghost" onClick={() => void runAction(() => api.del(`/v1/vault/secrets/${encodeURIComponent(s.ref)}`)).then(refresh)}>
                  Delete
                </Button>
              </div>
            ))}
          </div>
        )}
        <form className="form-row form-section" onSubmit={(e) => void addSecret(e)}>
          <div className="field-group">
            <Label htmlFor="secret-ref">Reference (e.g. provider.anthropic, github.token)</Label>
            <Input id="secret-ref" value={secretRef} onChange={(e) => setSecretRef(e.target.value)} required />
          </div>
          <div className="field-group grow">
            <Label htmlFor="secret-value">Secret value</Label>
            <Input id="secret-value" type="password" value={secretValue} onChange={(e) => setSecretValue(e.target.value)} required autoComplete="off" />
          </div>
          <Button variant="secondary" type="submit" disabled={data.state.vaultLocked}>
            Store secret
          </Button>
        </form>
      </section>

      <section className="section-tight">
        <p className="eyebrow">Models</p>
        <h2 className="section-title">Provider profiles</h2>
        {data.providers.length === 0 ? (
          <p className="empty-state">No provider profiles yet. The engine is model-agnostic; profiles map a provider to its base URL and vault credential.</p>
        ) : (
          <div className="list">
            {data.providers.map((p) => (
              <div key={p.id} className="list-row">
                <div className="grow">
                  <p className="row-title">
                    {p.name} <span className="fine-print">({p.kind})</span>
                  </p>
                  <p className="fine-print mono">
                    {p.baseUrl ?? 'default endpoint'} · credential {p.credentialRef ?? 'none'} · model {p.defaultModel ?? 'default'}
                  </p>
                </div>
                <Button variant="ghost" onClick={() => void runAction(() => api.del(`/v1/providers/${p.id}`)).then(refresh)}>
                  Delete
                </Button>
              </div>
            ))}
          </div>
        )}
        <form className="form-row form-section" onSubmit={(e) => void addProvider(e)}>
          <div className="field-group">
            <Label htmlFor="prov-name">Name</Label>
            <Input id="prov-name" value={providerName} onChange={(e) => setProviderName(e.target.value)} required />
          </div>
          <div className="field-group">
            <Label htmlFor="prov-kind">Kind</Label>
            <Select id="prov-kind" value={providerKind} onChange={(e) => setProviderKind(e.target.value)}>
              <option value="anthropic">anthropic</option>
              <option value="openrouter">openrouter</option>
              <option value="deepseek">deepseek</option>
              <option value="openai-compatible">openai-compatible</option>
              <option value="local">local</option>
              <option value="custom">custom</option>
            </Select>
          </div>
          <div className="field-group">
            <Label htmlFor="prov-url">Base URL</Label>
            <Input id="prov-url" value={providerBaseUrl} onChange={(e) => setProviderBaseUrl(e.target.value)} placeholder="default" />
          </div>
          <div className="field-group">
            <Label htmlFor="prov-ref">Vault credential ref</Label>
            <Input id="prov-ref" value={providerRef} onChange={(e) => setProviderRef(e.target.value)} placeholder="provider.key" />
          </div>
          <div className="field-group">
            <Label htmlFor="prov-model">Default model</Label>
            <Input id="prov-model" value={providerModel} onChange={(e) => setProviderModel(e.target.value)} placeholder="optional" />
          </div>
          <Button variant="secondary" type="submit">
            Add profile
          </Button>
        </form>
      </section>

      <section className="section-tight">
        <p className="eyebrow">Permissions</p>
        <h2 className="section-title">Policies</h2>
        {data.policies.length === 0 ? (
          <p className="empty-state">No policies yet.</p>
        ) : (
          <div className="list">
            {data.policies.map((p) => (
              <div key={p.id} className="list-row">
                <div className="grow">
                  <p className="row-title">{p.name}</p>
                  <p className="fine-print">
                    {p.scope} · {p.rules.length} rule{p.rules.length === 1 ? '' : 's'} · deny wins, unmatched actions ask
                  </p>
                </div>
                <Button variant="ghost" onClick={() => void runAction(() => api.del(`/v1/policies/${p.id}`)).then(refresh)}>
                  Delete
                </Button>
              </div>
            ))}
          </div>
        )}
        <form className="stack form-section" onSubmit={(e) => void addPolicy(e)}>
          <div className="form-grid">
            <div className="field-group">
              <Label htmlFor="pol-name">Policy name</Label>
              <Input id="pol-name" value={policyName} onChange={(e) => setPolicyName(e.target.value)} required />
            </div>
          </div>
          <div className="field-group">
            <Label htmlFor="pol-rules">Rules (JSON array)</Label>
            <TextArea id="pol-rules" rows={6} className="mono" value={policyRules} onChange={(e) => setPolicyRules(e.target.value)} />
          </div>
          <div className="form-actions">
            <Button variant="secondary" type="submit">
              Create policy
            </Button>
          </div>
        </form>
      </section>

      <section className="section-tight">
        <p className="eyebrow">Connections</p>
        <h2 className="section-title">Integrations</h2>
        <p className="fine-print">
          Optional and disabled by default. Tokens come from the vault. Mutating actions (push, PR, deploy, rollback, promote)
          always wait for approval in the call sheet. OpenStudio itself is never hosted on Vercel.
        </p>
        <div className="two-col form-section">
          <div className="stack">
            <p className="meta-label">
              GitHub · <StatusText tone={data.github.status === 'configured' ? 'accent' : 'muted'}>{data.github.status.toUpperCase()}</StatusText>
            </p>
            <div className="field-group">
              <Label htmlFor="gh-ref">Vault credential ref</Label>
              <Input id="gh-ref" value={githubRef} onChange={(e) => setGithubRef(e.target.value)} placeholder="github.token" />
            </div>
            <div className="field-group">
              <Label htmlFor="gh-config">Config JSON (optional baseUrl, owner/repo)</Label>
              <TextArea id="gh-config" rows={3} className="mono" value={githubConfig} onChange={(e) => setGithubConfig(e.target.value)} />
            </div>
            <div className="row-actions">
              <Button variant="secondary" onClick={() => void saveIntegration('github', githubRef, githubConfig)}>
                Save GitHub
              </Button>
              <Button variant="ghost" onClick={() => void runAction(() => api.del('/v1/integrations/github')).then(refresh)}>
                Disable
              </Button>
            </div>
          </div>
          <div className="stack">
            <p className="meta-label">
              Vercel · <StatusText tone={data.vercel.status === 'configured' ? 'accent' : 'muted'}>{data.vercel.status.toUpperCase()}</StatusText>
            </p>
            <div className="field-group">
              <Label htmlFor="vc-ref">Vault credential ref</Label>
              <Input id="vc-ref" value={vercelRef} onChange={(e) => setVercelRef(e.target.value)} placeholder="vercel.token" />
            </div>
            <div className="field-group">
              <Label htmlFor="vc-config">Config JSON (teamId, baseUrl)</Label>
              <TextArea id="vc-config" rows={3} className="mono" value={vercelConfig} onChange={(e) => setVercelConfig(e.target.value)} />
            </div>
            <div className="row-actions">
              <Button variant="secondary" onClick={() => void saveIntegration('vercel', vercelRef, vercelConfig)}>
                Save Vercel
              </Button>
              <Button variant="ghost" onClick={() => void runAction(() => api.del('/v1/integrations/vercel')).then(refresh)}>
                Disable
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="section-tight">
        <p className="eyebrow">Harnesses</p>
        <h2 className="section-title">Adapters</h2>
        {probeResult ? <p className="fine-print mono">{probeResult}</p> : null}
        <div className="list">
          {adapters.map((a) => (
            <div key={a.id} className="list-row">
              <div className="grow">
                <p className="row-title">
                  {a.name} <span className="fine-print mono">({a.id})</span>
                </p>
                <p className="fine-print">
                  {a.probe?.installed ? `installed — ${a.probe.version ?? 'version unknown'}` : 'not detected on PATH'}
                  {a.probe?.notes ? ` · ${a.probe.notes}` : ''} · events {a.capabilities.structuredEvents ? 'structured' : 'terminal'} ·
                  approvals {a.capabilities.approvalBridge} · resume {a.capabilities.sessionResume ? 'yes' : 'no'}
                </p>
              </div>
              <Button variant="ghost" onClick={() => void probeAdapter(a.id)}>
                Probe
              </Button>
            </div>
          ))}
        </div>
      </section>

      <section className="section-tight">
        <p className="eyebrow">Access</p>
        <h2 className="section-title">Browser sessions</h2>
        <p className="fine-print">
          Sessions are HttpOnly cookies issued after pairing; only their hashes are stored. Revoking the session this browser is
          using will sign it out on the next request.
        </p>
        {sessions.length === 0 ? (
          <p className="empty-state">No active sessions.</p>
        ) : (
          <div className="list">
            {sessions.map((s) => (
              <div key={s.id} className="list-row">
                <div className="grow">
                  <p className="row-title mono">{s.id}…</p>
                  <p className="fine-print">
                    {s.kind} · created {new Date(s.createdAt).toLocaleString()}
                  </p>
                </div>
                <Button variant="ghost" onClick={() => void revokeSession(s.id)}>
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="section-tight">
        <p className="eyebrow">Ownership</p>
        <h2 className="section-title">Your data</h2>
        <p className="fine-print">
          Export writes all user-meaningful data as portable JSON (secrets, auth sessions and terminal logs are excluded). Import
          merges by id — keep a backup before importing into a populated studio.
        </p>
        <div className="row-actions form-section">
          <Button variant="secondary" onClick={() => void doExport()}>
            Export data
          </Button>
        </div>
        {exportPath ? <p className="fine-print mono">Exported to {exportPath}</p> : null}
        <form className="form-row form-section" onSubmit={(e) => void doImport(e)}>
          <div className="field-group grow">
            <Label htmlFor="import-path">Import directory (contains data.json)</Label>
            <Input id="import-path" value={importPath} onChange={(e) => setImportPath(e.target.value)} required />
          </div>
          <div className="field-group">
            <Label htmlFor="import-mode">Conflict policy</Label>
            <Select id="import-mode" value={importMode} onChange={(e) => setImportMode(e.target.value as 'merge' | 'empty')}>
              <option value="merge">merge — overwrite by id</option>
              <option value="empty">empty — replace all studio data</option>
            </Select>
          </div>
          <Button variant="secondary" type="submit">
            Import
          </Button>
        </form>
      </section>
    </div>
  );
}
