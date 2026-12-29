// Template loader + minimal variable substitution.
// A project's own copy under .formal/settings/templates/ wins over the one in
// the package, so that editing it there has an effect. We deliberately keep
// substitution simple ({{name}}) so templates remain valid documents on their
// own.

import path from 'node:path';
import { PKG_TEMPLATES, projectPaths } from './paths.js';
import { exists, readFile, writeFileSafe } from '../utils/fs.js';

const VAR_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

// The texts a document may have come from: the project's copy, then the
// package's.
export function templateSources(projectRoot, relPath) {
  return [projectPaths(projectRoot).settingsTemplates, PKG_TEMPLATES]
    .map((dir) => path.join(dir, relPath)).filter(exists).map(readFile);
}

export function renderTemplate(projectRoot, relPath, vars = {}) {
  const [src] = templateSources(projectRoot, relPath);
  return src.replace(VAR_RE, (_, key) => {
    if (key in vars) return String(vars[key]);
    return `{{${key}}}`; // leave unresolved placeholders intact
  });
}

export function writeRendered(projectRoot, dest, relTemplate, vars, { overwrite = false } = {}) {
  const rendered = renderTemplate(projectRoot, relTemplate, vars);
  return writeFileSafe(dest, rendered, { overwrite });
}
