// Fixture process that ignores SIGINT/SIGTERM and spawns a child that also ignores them.
import { spawn } from 'node:child_process';

const child = spawn(process.execPath, ['-e', 'process.on("SIGTERM",()=>{});process.on("SIGINT",()=>{});setInterval(()=>{},1000)'], {
  stdio: 'ignore',
});
process.on('SIGTERM', () => {});
process.on('SIGINT', () => {});
process.stdout.write(JSON.stringify({ pid: process.pid, child: child.pid }) + '\n');
setInterval(() => {}, 1000);
