// Stand-ins for java, tlc and dafny, so the workflow can be tested without
// them. What the contract derivation needs is replayed from the output the
// real tools gave for test/fixtures/counter (see formal/recording.test.js),
// so src/contract/ itself runs for real; the verdict of a check is whatever
// the test says.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const COUNTER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'counter');
export const RECORDINGS = path.join(COUNTER, 'recorded');

export const TLC_COVERAGE = `The coverage statistics at 2026-01-01 00:00:00
<Init line 9, col 1 to line 9, col 4 of module model>: 1:1
<Add line 10, col 1 to line 10, col 6 of module model>: 5:15
End of statistics.`;
export const TLC_PASS = `echo "Model checking completed. No error has been found."
echo "${TLC_COVERAGE}"
echo "16 states generated, 6 distinct states found, 0 states left on queue."
exit 0`;
export const dafnyVerified = (n = 3) => `echo "Dafny program verifier finished with ${n} verified, 0 errors"; exit 0`;

const bin = (root) => path.join(root, '.formal', 'tools', 'bin');

function script(file, body) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
}

// `check`: shell code for `tla check`, which passes neither -dump nor -simulate.
// `replay`: files to use in place of a recording, by its name.
export function fakeTlc(root, check = TLC_PASS, replay = {}) {
  const recordings = path.join(root, '.replay');
  fs.cpSync(RECORDINGS, recordings, { recursive: true });
  for (const [name, file] of Object.entries(replay)) fs.copyFileSync(file, path.join(recordings, name));
  script(path.join(bin(root), 'tlc'), `args=("$@")
for i in "\${!args[@]}"; do
  if [ "\${args[$i]}" = -dump ]; then
    if [ "\${args[$i+1]}" = dot,actionlabels ]; then out="\${args[$i+2]}"; cp "${recordings}/$(basename "$out")" "$out"
    else cp "${recordings}/states.dump" "\${args[$i+1]}.dump"; fi
    exit 0
  fi
done
${check}`);
}

// `verify` / `build`: shell code for those commands; a build has $target and
// $out (the --output argument).
export function fakeDafny(root, { verify = dafnyVerified(), build = 'echo "// generated for $target" > "$out.$target"; exit 0' } = {}) {
  script(path.join(bin(root), 'dafny'), `for a in "$@"; do case "$a" in
  --output:*) out="\${a#--output:}" ;;
  --target:*) target="\${a#--target:}" ;;
esac; done
case "$1" in
  translate) cp "${RECORDINGS}/run.js" "$out.js"; exit 0 ;;
  build) mkdir -p "$(dirname "$out")"
${build}
  ;;
esac
${verify}`);
}

// TLA+'s parser runs through \`java\` on PATH. → the PATH to use.
export function fakeSany(root, body = `cat "${RECORDINGS}/sany.xml"`) {
  const jar = path.join(root, '.formal', 'tools', 'tla', 'tla2tools.jar');
  fs.mkdirSync(path.dirname(jar), { recursive: true });
  fs.writeFileSync(jar, '');
  const dir = path.join(root, '.fake-java');
  script(path.join(dir, 'java'), body);
  return process.env.PATH.split(path.delimiter)[0] === dir ? process.env.PATH : `${dir}${path.delimiter}${process.env.PATH}`;
}

// Everything succeeding. Changes PATH of this process and its children.
export function installFakeTools(root) {
  fakeTlc(root);
  fakeDafny(root);
  process.env.PATH = fakeSany(root);
}

// The model the recordings belong to.
export function writeCounterModel(p) {
  fs.mkdirSync(p.tla.dir, { recursive: true });
  for (const f of ['model.tla', 'model.cfg']) fs.copyFileSync(path.join(COUNTER, f), path.join(p.tla.dir, f));
}

// The documents a person writes, as short as `validate` accepts them.
export function fillIn(p) {
  fs.writeFileSync(p.brief, '# Brief\n\nA counter that several callers share.\n');
  fs.writeFileSync(p.requirements, '# Requirements\n\n- F1. A caller can add one.\n- INV1. The counter never exceeds Max.\n');
  fs.mkdirSync(p.implementation.dir, { recursive: true });
  fs.writeFileSync(p.implementation.plan, '# Plan\n\nOne module with one function per operation.\n');
}
