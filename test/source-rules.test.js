// contract/source.js: what an author's Dafny file may contain.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceProblems } from '../src/contract/source.js';

const problems = (text, file = 'spec.dfy') => sourceProblems([{ file, text }, { file: 'sub/more.dfy', text: '' }], ['model.dfy']);

test('ordinary code is accepted, whatever its comments and strings say', () => {
  assert.deepEqual(problems(`include "model.dfy"
include "sub/more.dfy"
module M {
  // assume {:axiom} false
  /* nested /* expect */ assume */
  const c := 'x' const quote := '"' const back := '\\\\' const s := "assume {:axiom} \\" @Axiom" const v := @"assume ""expect"" \\"
  const a' := {1, 2} const m := map[1 := 2]
  lemma {:induction false} {:vcs_split_on_every_assert} L(s: seq<int>, assumed: int)
    ensures forall i {:trigger s[i]} :: 0 <= i < |s| ==> s[i] == s[i] {}
  twostate lemma T() { label L: assert old@L(true); }
}`), []);
});

test('Windows line ends, tabs and a byte order mark are ordinary', () => {
  assert.deepEqual(problems('\uFEFFmodule M {\r\n\t// a comment, é\r\n}\r\n'), []);
});

for (const [what, text, message] of [
  ['assume', 'method M() {\n  assume false; }', /spec\.dfy:2: 'assume'/],
  ['assume with an attribute', 'method M() { assume {:axiom} false; }', /'assume'/],
  ['a choice that assumes', 'method M() { var x :| assume {:axiom} x > x; }', /'assume'/],
  ['expect', 'method M() { expect false; }', /'expect'/],
  ['after a quote character', `const q := '"' method M() { assume false; } const r := '"'`, /'assume'/],
  ['after a comment inside a string', 'const q := "/*" method M() { assume false; } const r := "*/"', /'assume'/],
  ['after a verbatim string', 'const q := @"\\" method M() { assume false; } const r := ""', /'assume'/],
  ['an axiom', 'lemma {:axiom} L() ensures false', /\{:axiom\}/],
  ['an axiom with spaces', 'lemma {  : axiom} L() ensures false', /\{:axiom\}/],
  ['extern code', 'method {:extern} M() ensures false', /\{:extern\}/],
  ['skipped verification', 'method {:verify false} M() {}', /\{:verify\}/],
  ['options', 'module {:options "--allow-axioms"} M {}', /\{:options\}/],
  ['an attribute nobody has looked at', 'method {:futuristic} M() {}', /\{:futuristic\}/],
  ['the @ form', '@Axiom lemma L() ensures false', /@Axiom/],
  ['an assume behind a carriage return', 'method M() {\n  // note\r assume false;\n}', /spec\.dfy:2: the character U\+000D/],
  ['a character that reorders the line', 'method M() { /* \u202e */ }', /U\+202E/],
  ['a replaceable module', 'replaceable module A { lemma L() ensures false }', /'replaceable'/],
  ['a replacing module', 'module B replaces A { }', /'replaces'/],
  ['an abstract module', 'abstract module A { lemma L() ensures false }', /'abstract'/],
  ['an iterator', 'iterator I() yields (x: int) yield ensures false', /'iterator'/],
  ['an include outside dafny/', 'include "../elsewhere.dfy"', /is not a \.dfy file inside/],
  ['an include of the compiled output', 'include "out/js/x.dfy"', /is not a \.dfy file inside/],
  ['an include that hides its target', 'include "sub\\u002fmore.dfy"', /is not a \.dfy file inside/],
]) {
  test(`refused: ${what}`, () => {
    const found = problems(text);
    assert.ok(found.some((f) => message.test(f)), found.join('\n'));
  });
}
