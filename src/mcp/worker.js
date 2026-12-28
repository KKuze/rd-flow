// Child process that executes exactly one MCP tool call (see run-tool.js).
//
// Services are synchronous (spawnSync), so running TLC inside the server
// would leave it unable to answer pings or cancellations for minutes. A
// process per call keeps the server responsive and the services unchanged.

import { TOOLS } from './tools.js';

// If the server goes away mid-call, finish the work instead of dying on a
// broken log pipe halfway through (e.g. an install that must roll back).
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});

process.once('message', async ({ tool, projectRoot, args }) => {
  let reply;
  try {
    reply = { result: await TOOLS[tool].run(projectRoot, args) };
  } catch (err) {
    reply = { error: err.message };
  }
  if (!process.connected) return;
  process.send(reply, () => {
    if (process.connected) process.disconnect();
  });
});
