import { specPaths } from './paths.js';
import { writeRendered } from './templates.js';
import { ensureDir } from '../utils/fs.js';
import { readManifest, updateManifest } from './status.js';
import { contractOperations } from './contract.js';
import { enforceGate, moveForward, recordOverride } from './integrity.js';

export function scaffold(projectRoot, name, { force = false } = {}) {
  const manifest = readManifest(projectRoot, name);
  if (!manifest) throw new Error(`spec '${name}' not found`);
  const gate = enforceGate(projectRoot, name, 'implement', manifest, { force });

  const p = specPaths(projectRoot, name);
  ensureDir(p.implementation.dir);
  const vars = {
    spec_name: name,
    operation_rows: contractOperations(p).map((op) => `| \`dafny/spec.dfy::${op}\` | (file:lineno) |       |`).join('\n'),
  };
  const plan = writeRendered(projectRoot, p.implementation.plan, 'implementation/plan.md', vars);
  writeRendered(projectRoot, p.implementation.mapping, 'implementation/mapping.md', vars);

  updateManifest(projectRoot, name, (m) => {
    recordOverride(m, gate);
    if (plan.written) m.artifacts.implementation_plan = 'draft';
    moveForward(m, 'implement', `Author plan.md & mapping.md, then run \`rd-flow validate ${name}\`.`);
  });
  return { ...p.implementation, gate };
}
