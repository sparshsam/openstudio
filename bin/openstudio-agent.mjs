#!/usr/bin/env node
import { register } from 'tsx/esm/api';
register();
const { runAgentCli } = await import('../src/bridge/src/agent-cli.ts');
await runAgentCli(process.argv.slice(2));
