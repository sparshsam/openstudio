// Deterministic fixture agent for tests: prints "ready", echoes stdin lines.
process.stdout.write('ready\n');
let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (line === 'exit') {
      process.stdout.write('bye\n');
      process.exit(0);
    }
    process.stdout.write(`echo: ${line}\n`);
  }
});
process.stdin.on('end', () => process.exit(0));
setInterval(() => {}, 1000);
