// Installer.
//
// What `rd-flow init` does, in order:
//   1. Create `.formal/` + subdirs in the target project.
//   2. Copy package `templates/` -> `.formal/settings/templates/`.
//   3. Copy package `rules/`     -> `.formal/settings/rules/`.
//   4. Copy package `skills/`    -> the agent's skills dir (`.claude/skills/`).
//   5. Write `.formal/config.json` describing the install.
//
// All copies are idempotent: existing files are preserved unless --force is
// passed, so the installer is safe to re-run after manual edits. Which of them
// differ from this version of rd-flow is reported: whether that is an edit or
// an older version cannot be told. While there are any, `rd_flow_version` in
// config.json stays the version that was last installed completely.

import fs from 'node:fs';
import path from 'node:path';
import { PACKAGE_ROOT, PKG_TEMPLATES, PKG_RULES, PKG_SKILLS, projectPaths } from '../services/paths.js';
import { ensureDir, copyTree, writeFileSafe } from '../utils/fs.js';
import { info, step, warn } from '../utils/log.js';
import { DEFAULT_TIMEOUTS } from '../services/config.js';
import { claudeCode } from '../agents/claude-code.js';

// Agents rd-flow can install skills for. Add adapters under src/agents/.
const AGENTS = { [claudeCode.id]: claudeCode };

export function install(projectRoot, { force = false, agent = claudeCode.id } = {}) {
  // Checked before anything is written.
  if (!Object.hasOwn(AGENTS, agent)) {
    const given = agent === true ? '--agent needs a name' : `unsupported agent '${agent}'`;
    throw new Error(`init: ${given} (supported: ${Object.keys(AGENTS).join(', ')})`);
  }
  const skillsRelative = AGENTS[agent].skillsDestRelative;
  const skillsDest = path.join(projectRoot, skillsRelative);
  const p = projectPaths(projectRoot);
  info(`installing rd-flow into ${projectRoot}`);

  // 1. Skeleton directories
  for (const dir of [p.formal, p.settings, p.settingsTemplates, p.settingsRules, p.specs, p.steering]) {
    ensureDir(dir);
  }
  step(`created .formal/ skeleton`);

  // 2-3. Templates + rules
  const tResults = copyTree(PKG_TEMPLATES, p.settingsTemplates, { overwrite: force });
  step(`templates: ${tResults.filter((r) => r.written).length}/${tResults.length} written`);
  const rResults = copyTree(PKG_RULES, p.settingsRules, { overwrite: force });
  step(`rules: ${rResults.filter((r) => r.written).length}/${rResults.length} written`);

  // 4. Skills — the agent decides where they go.
  ensureDir(skillsDest);
  const sResults = copyTree(PKG_SKILLS, skillsDest, { overwrite: force });
  step(`skills (${agent}): ${sResults.filter((r) => r.written).length}/${sResults.length} written`);

  const outdated = [...tResults, ...rResults, ...sResults].filter((r) => r.differs).map((r) => path.relative(projectRoot, r.file)).sort();
  if (outdated.length) {
    warn(`kept ${outdated.length} file(s) that differ from rd-flow ${readPkgVersion()} (edited, or from an older version):`);
    for (const f of outdated) warn(`  - ${f}`);
    warn('they are the ones in use; `rd-flow init --force` replaces them, edits included');
  }

  // 5. Config — bookkeeping keys are refreshed; user-owned keys (e.g.
  // `timeouts`) survive re-installs.
  const existing = readExistingConfig(p.config);
  const config = {
    ...existing,
    timeouts: { ...DEFAULT_TIMEOUTS, ...(existing.timeouts || {}) },
    rd_flow_version: outdated.length ? existing.rd_flow_version ?? 'unknown' : readPkgVersion(),
    installed_at: new Date().toISOString(),
    agent,
    paths: {
      formal: '.formal',
      specs: '.formal/specs',
      templates: '.formal/settings/templates',
      rules: '.formal/settings/rules',
      skills: skillsRelative,
    },
  };
  writeFileSafe(p.config, JSON.stringify(config, null, 2) + '\n', { overwrite: true });
  step(`wrote ${path.relative(projectRoot, p.config)}`);

  info('install complete');
  return { ...p, outdated };
}

function readExistingConfig(file) {
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    warn(`existing ${path.basename(file)} is not valid JSON; replacing it`);
    return {};
  }
}

function readPkgVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'));
    return pkg.version || '0.0.0';
  } catch {
    return '0.0.0';
  }
}
