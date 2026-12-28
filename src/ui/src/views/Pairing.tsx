import { useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import { Button, Input, Label } from '@openstudio/ui-kit';

export function Pairing({ onPaired }: { onPaired: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/v1/auth/pair', { code: code.trim() });
      onPaired();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="pairing">
      <p className="eyebrow">OpenStudio · local</p>
      <h1 className="hero-title">
        Your studio.
        <br />
        Your agents.
        <br />
        Your terms.
      </h1>
      <p className="lede">
        This is the local OpenStudio daemon. Pair this browser with the one-time code printed by{' '}
        <code>openstudio start</code> (or run <code>openstudio pair</code> in a terminal).
      </p>
      <form className="form-row" onSubmit={(e) => void submit(e)}>
        <div className="field-group">
          <Label htmlFor="pairing-code">Pairing code</Label>
          <Input
            id="pairing-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="e.g. 9F3A2C10"
            autoComplete="off"
            autoFocus
            required
          />
        </div>
        <Button variant="primary" type="submit" disabled={busy || code.trim().length === 0}>
          {busy ? 'Pairing…' : 'Pair this browser'}
        </Button>
      </form>
      {error ? (
        <p className="error-text" role="alert">
          {error}
        </p>
      ) : null}
      <p className="fine-print">
        The daemon listens on loopback only. Sessions are HttpOnly cookies; no tokens are stored in this browser.
      </p>
    </main>
  );
}
