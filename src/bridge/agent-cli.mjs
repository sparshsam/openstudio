// OpenStudio agent CLI — non-MCP fallback for agents to call the bridge tools.
// Usage: node agent-cli.mjs <tool> '<json args>'   or   node agent-cli.mjs <tool> --key value ...
const apiUrl = process.env.OPENSTUDIO_API_URL ?? '';
const token = process.env.OPENSTUDIO_BRIDGE_TOKEN ?? '';

function parseArgs(argv) {
  const [tool, ...rest] = argv;
  if (!tool) return { tool: null, args: {} };
  if (rest.length === 1 && rest[0].trim().startsWith('{')) {
    try {
      return { tool, args: JSON.parse(rest[0]) };
    } catch (err) {
      throw new Error(`Invalid JSON args: ${err.message}`);
    }
  }
  const args = {};
  for (let i = 0; i < rest.length; i++) {
    const item = rest[i];
    if (item.startsWith('--')) {
      const eq = item.indexOf('=');
      if (eq > 0) {
        args[item.slice(2, eq)] = item.slice(eq + 1);
      } else {
        args[item.slice(2)] = rest[++i] ?? '';
      }
    }
  }
  return { tool, args };
}

async function main() {
  const { tool, args } = parseArgs(process.argv.slice(2));
  if (!tool) {
    console.error('Usage: agent-cli <tool> [json-args | --key value ...]');
    console.error('Tools: task_complete, request_input, propose_task, propose_knowledge, report_progress, approve');
    process.exit(2);
  }
  if (!apiUrl || !token) {
    console.error('OPENSTUDIO_API_URL and OPENSTUDIO_BRIDGE_TOKEN must be set');
    process.exit(1);
  }
  const res = await fetch(`${apiUrl}/v1/bridge/${encodeURIComponent(tool)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`Bridge error ${res.status}: ${text}`);
    process.exit(1);
  }
  console.log(text);
}

main().catch((err) => {
  console.error(String(err?.message ?? err));
  process.exit(1);
});
