// The fake tools of the other tests (helpers/fake-tools.js) replay what the
// real ones print for test/fixtures/counter. This checks the recordings are
// still what they print; RD_FLOW_RECORD=1 renews them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compareWithTlc } from '../../src/contract/compare.js';
import { parseConfig } from '../../src/contract/config.js';
import { loadModule } from '../../src/contract/sany.js';
import { translate } from '../../src/contract/translate.js';
import { RECORDINGS } from '../helpers/fake-tools.js';
import { COUNTER, dafny, sany, tlc } from '../helpers/real-tools.js';

test('recorded tool output is what the tools print', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-record-'));
  const keep = (file, as) => fs.copyFileSync(file, path.join(dir, as));
  try {
    const xml = sany(COUNTER);
    fs.writeFileSync(path.join(dir, 'sany.xml'), xml);
    const config = parseConfig(fs.readFileSync(path.join(COUNTER, 'model.cfg'), 'utf8'));
    const verdict = compareWithTlc({
      translation: translate(loadModule(xml), config),
      config,
      tlaDir: COUNTER,
      distinctStates: 6,
      tlc: (args, cwd) => {
        const r = tlc(args, cwd);
        for (const f of ['states.dump', 'probe1.dot', 'probe2.dot', 'enabled.dot']) if (fs.existsSync(path.join(cwd, f))) keep(path.join(cwd, f), f);
        return r;
      },
      dafny: (args) => {
        const r = dafny(args);
        keep(`${args.find((a) => a.startsWith('--output:')).slice(9)}.js`, 'run.js');
        return r;
      },
    });
    assert.equal(verdict.status, 'verified', verdict.summary);
    for (const f of fs.readdirSync(dir)) {
      if (process.env.RD_FLOW_RECORD) {
        fs.mkdirSync(RECORDINGS, { recursive: true });
        fs.copyFileSync(path.join(dir, f), path.join(RECORDINGS, f));
      }
      assert.ok(fs.readFileSync(path.join(dir, f)).equals(fs.readFileSync(path.join(RECORDINGS, f))), `${f} is out of date: run with RD_FLOW_RECORD=1`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
