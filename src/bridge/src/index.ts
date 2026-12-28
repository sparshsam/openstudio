/** Tool names exposed by the per-run agent bridge (MCP stdio server + CLI wrapper). */
export const BRIDGE_TOOLS = [
  'task_complete',
  'request_input',
  'propose_task',
  'propose_knowledge',
  'report_progress',
  'approve',
] as const;

export type BridgeTool = (typeof BRIDGE_TOOLS)[number];
