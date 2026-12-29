// MCP server: exposes the service layer to agents over stdio.
//
// Started with `rd-flow mcp`. The project root is fixed when the server
// starts; tools never take a path, so an agent cannot reach other projects.

import fs from 'node:fs';
import path from 'node:path';
import { McpServer, fromJsonSchema } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { PACKAGE_ROOT } from '../services/paths.js';
import { TOOLS } from './tools.js';
import { runTool } from './run-tool.js';

const PROGRESS_INTERVAL_MS = 5_000;

const INSTRUCTIONS = `rd-flow drives a spec through TLA+ -> check -> Dafny -> prove -> implement -> validate.
Start with workflow_status and follow each spec's next_action. Messages name CLI commands; use the matching tool instead (\`rd-flow tla check x\` is tla_check, \`rd-flow impl scaffold x\` is implementation_scaffold).
Editing a checked file, updating the tools or answering a question makes a result stale, so re-run the check. When a gate is closed, fix the check rather than using force.`;

export function createServer(projectRoot) {
  const { version } = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'));
  const server = new McpServer({ name: 'rd-flow', version }, { instructions: INSTRUCTIONS });
  for (const [name, tool] of Object.entries(TOOLS)) {
    server.registerTool(
      name,
      { description: tool.description, inputSchema: fromJsonSchema(tool.input), annotations: tool.annotations },
      (args, ctx) => handleCall(name, projectRoot, args, ctx),
    );
  }
  return server;
}

async function handleCall(name, projectRoot, args, ctx) {
  const stopProgress = reportProgress(name, ctx);
  try {
    const result = await runTool(name, projectRoot, args, { signal: ctx.mcpReq.signal });
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result };
  } catch (err) {
    return { content: [{ type: 'text', text: err.message }], isError: true };
  } finally {
    stopProgress();
  }
}

// Heartbeat for clients that asked for progress, so that their idle timeout
// doesn't end a long model check.
function reportProgress(name, ctx) {
  const progressToken = ctx.mcpReq._meta?.progressToken;
  if (progressToken === undefined) return () => {};
  const started = Date.now();
  const timer = setInterval(() => {
    const progress = Math.round((Date.now() - started) / 1000);
    ctx.mcpReq
      .notify({ method: 'notifications/progress', params: { progressToken, progress, message: `${name}: running for ${progress}s` } })
      .catch(() => {}); // the client is gone; the call itself is aborted separately
  }, PROGRESS_INTERVAL_MS);
  return () => clearInterval(timer);
}

export function resolveProjectRoot(option, env = process.env, cwd = process.cwd()) {
  // Claude Code sets CLAUDE_PROJECT_DIR for the stdio servers it spawns.
  const root = path.resolve(cwd, option || env.CLAUDE_PROJECT_DIR || '.');
  if (!fs.statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`mcp: project directory not found: ${root}`);
  }
  return root;
}

export function serve({ project } = {}) {
  const projectRoot = resolveProjectRoot(project);
  const handle = serveStdio(() => createServer(projectRoot), {
    onerror: (err) => console.error(`[rd-flow] mcp: ${err.message}`),
  });
  // Closing aborts calls in flight, which kills running checks; without this
  // a signal would orphan them, since they live in their own process group.
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.once(sig, () => handle.close().finally(() => process.exit(0)));
  }
  return handle;
}
