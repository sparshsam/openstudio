import { describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

describe('agent bridge MCP server', () => {
  it('speaks MCP over stdio and forwards tool calls to the local bridge API', async () => {
    const requests: { path: string; auth: string | undefined; body: unknown }[] = [];
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        requests.push({ path: req.url ?? '', auth: req.headers.authorization, body: JSON.parse(body || '{}') });
        res.setHeader('content-type', 'application/json');
        if (req.url === '/v1/bridge/approve') {
          res.end(JSON.stringify({ decision: 'approve', behavior: 'allow', message: 'ok' }));
        } else {
          res.end(JSON.stringify({ ok: true }));
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const port = (server.address() as { port: number }).port;

    const child = spawn(process.execPath, [resolve('src/bridge/mcp-server.mjs')], {
      env: {
        ...process.env,
        OPENSTUDIO_API_URL: `http://127.0.0.1:${port}`,
        OPENSTUDIO_BRIDGE_TOKEN: 'bridge-secret-token',
      },
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    const lines: Record<string, unknown>[] = [];
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d.toString();
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (line) lines.push(JSON.parse(line));
      }
    });
    const send = (obj: unknown) => child.stdin.write(JSON.stringify(obj) + '\n');
    const waitFor = async (id: number) => {
      for (let i = 0; i < 200; i++) {
        const found = lines.find((l) => l.id === id);
        if (found) return found;
        await new Promise((r) => setTimeout(r, 20));
      }
      throw new Error(`no response for id ${id}`);
    };

    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
    const init = await waitFor(1);
    expect((init.result as { serverInfo: { name: string } }).serverInfo.name).toBe('openstudio-bridge');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = await waitFor(2);
    const names = (tools.result as { tools: { name: string }[] }).tools.map((t) => t.name);
    expect(names).toContain('task_complete');
    expect(names).toContain('approve');

    send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'task_complete', arguments: { summary: 'done' } } });
    const done = await waitFor(3);
    expect((done.result as { content: { text: string }[] }).content[0].text).toContain('ok');

    send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'approve', arguments: { request: { argv: ['rm'] }, summary: 'rm' } } });
    const approval = await waitFor(4);
    const approvalBody = JSON.parse((approval.result as { content: { text: string }[] }).content[0].text);
    expect(approvalBody.behavior).toBe('allow');

    // Claude Code --permission-prompt-tool payload shape.
    send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'approve', arguments: { tool_name: 'Bash', input: { command: 'npm install lodash' } } },
    });
    const claudeApproval = await waitFor(5);
    const claudeBody = JSON.parse((claudeApproval.result as { content: { text: string }[] }).content[0].text);
    expect(claudeBody.behavior).toBe('allow');
    expect(claudeBody.updatedInput).toEqual({ command: 'npm install lodash' });

    expect(requests).toHaveLength(3);
    expect(requests[0].path).toBe('/v1/bridge/task_complete');
    expect(requests[0].auth).toBe('Bearer bridge-secret-token');
    expect(requests[0].body).toEqual({ summary: 'done' });
    expect(requests[2].body).toEqual({ tool_name: 'Bash', input: { command: 'npm install lodash' }, timeoutMs: 300000 });

    child.stdin.end();
    child.kill('SIGTERM');
    await new Promise<void>((r) => server.close(() => r()));
  });
});
