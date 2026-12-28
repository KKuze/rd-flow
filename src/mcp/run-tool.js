// Runs one tool call in a worker process (worker.js).

import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TOOLS } from './tools.js';

const WORKER = fileURLToPath(new URL('./worker.js', import.meta.url));

// Resolves with the tool's result; rejects with its error, or when `signal`
// aborts a killable tool. Other tools ignore `signal` and run to completion.
export function runTool(tool, projectRoot, args, { signal } = {}) {
  return new Promise((resolve, reject) => {
    const abortable = TOOLS[tool].killable ? signal : undefined;
    if (abortable?.aborted) {
      reject(new Error(`${tool} cancelled`));
      return;
    }
    const child = fork(WORKER, [], {
      // The server's stdout carries the protocol, so the worker's log output
      // goes to our stderr instead.
      stdio: ['ignore', 2, 2, 'ipc'],
      // Own process group: killing it also reaches java / dafny / z3.
      detached: process.platform !== 'win32',
      execArgv: [],
    });
    const onAbort = () => {
      killTree(child);
      settle(reject, new Error(`${tool} cancelled`));
    };
    const settle = (fn, value) => {
      abortable?.removeEventListener('abort', onAbort);
      fn(value);
    };
    abortable?.addEventListener('abort', onAbort, { once: true });

    child.once('message', (reply) => {
      if (reply.error !== undefined) settle(reject, new Error(reply.error));
      else settle(resolve, reply.result);
    });
    child.once('error', (err) => settle(reject, err));
    // After a normal reply the promise is already settled and this is a no-op.
    child.once('close', (code, sig) => {
      settle(reject, new Error(`${tool} worker ended without a result (${sig || `exit ${code}`})`));
    });
    // A failed send surfaces through 'error' / 'close' above.
    child.send({ tool, projectRoot, args }, () => {});
  });
}

function killTree(child) {
  try {
    if (process.platform === 'win32') child.kill('SIGKILL');
    else process.kill(-child.pid, 'SIGKILL');
  } catch {
    // Already gone.
  }
}
