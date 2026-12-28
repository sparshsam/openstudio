// OpenStudio agent bridge — minimal MCP server over stdio (JSON-RPC 2.0, newline-delimited).
// Launch: node mcp-server.mjs (configured in an adapter's MCP config with per-run scoped env).
import readline from 'node:readline';

const apiUrl = process.env.OPENSTUDIO_API_URL ?? '';
const token = process.env.OPENSTUDIO_BRIDGE_TOKEN ?? '';
const SERVER_INFO = { name: 'openstudio-bridge', version: '0.1.0' };

const TOOLS = [
  {
    name: 'task_complete',
    description: 'Mark the current OpenStudio task run as done and record a handoff summary.',
    inputSchema: {
      type: 'object',
      properties: { summary: { type: 'string' }, artifacts: { type: 'array', items: { type: 'string' } } },
      required: ['summary'],
    },
  },
  {
    name: 'request_input',
    description: 'Ask the operator for input; creates a pending item in the OpenStudio UI.',
    inputSchema: {
      type: 'object',
      properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } } },
      required: ['question'],
    },
  },
  {
    name: 'propose_task',
    description: 'Propose a follow-up task for human approval (does not dispatch anything).',
    inputSchema: {
      type: 'object',
      properties: { title: { type: 'string' }, description: { type: 'string' }, suggestedAgent: { type: 'string' } },
      required: ['title', 'description'],
    },
  },
  {
    name: 'propose_knowledge',
    description: 'Propose a draft knowledge entry for the workspace (requires human acceptance).',
    inputSchema: {
      type: 'object',
      properties: { title: { type: 'string' }, body: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } },
      required: ['title', 'body'],
    },
  },
  {
    name: 'report_progress',
    description: 'Report the current activity for the workstation (visibility only).',
    inputSchema: {
      type: 'object',
      properties: { status: { type: 'string' }, note: { type: 'string' } },
      required: ['status'],
    },
  },
  {
    name: 'approve',
    description: 'Ask the human operator to approve a permission request (long-polls until decided).',
    inputSchema: {
      type: 'object',
      properties: {
        request: { type: 'object' },
        summary: { type: 'string' },
        risk: { type: 'string' },
        timeoutMs: { type: 'number' },
        tool_name: { type: 'string' },
        input: { type: 'object' },
      },
    },
  },
];

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

async function callBridge(name, args) {
  if (!apiUrl || !token) throw new Error('OpenStudio bridge environment is not configured');
  const inputArgs = args && typeof args === 'object' ? args : {};
  const isClaudePermission = name === 'approve' && typeof inputArgs.tool_name === 'string';
  const originalInput = isClaudePermission ? inputArgs.input : undefined;
  const body = isClaudePermission
    ? { tool_name: inputArgs.tool_name, input: inputArgs.input ?? {}, timeoutMs: inputArgs.timeoutMs ?? 300000 }
    : inputArgs;
  const res = await fetch(`${apiUrl}/v1/bridge/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    return { content: [{ type: 'text', text: JSON.stringify({ error: data.error ?? data.title ?? text, status: res.status }) }], isError: true };
  }
  if (name === 'approve') {
    const behavior = data.behavior ?? (data.decision === 'approve' ? 'allow' : 'deny');
    const out = { behavior };
    if (behavior === 'allow' && originalInput !== undefined) out.updatedInput = originalInput;
    if (data.message) out.message = data.message;
    return { content: [{ type: 'text', text: JSON.stringify(out) }] };
  }
  return { content: [{ type: 'text', text: JSON.stringify(data) }] };
}

async function handleRequest(msg) {
  const { method, params } = msg;
  if (method === 'initialize') {
    return {
      protocolVersion: params?.protocolVersion ?? '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
    };
  }
  if (method === 'tools/list') return { tools: TOOLS };
  if (method === 'tools/call') {
    const name = params?.name;
    if (!TOOLS.some((t) => t.name === name)) throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
    return callBridge(name, params?.arguments ?? {});
  }
  if (method === 'ping') return {};
  throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 });
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  // Notifications have no id and get no response.
  if (msg.id === undefined || msg.id === null) return;
  try {
    const result = await handleRequest(msg);
    send({ jsonrpc: '2.0', id: msg.id, result });
  } catch (err) {
    send({ jsonrpc: '2.0', id: msg.id, error: { code: err.code ?? -32603, message: String(err.message ?? err) } });
  }
});
