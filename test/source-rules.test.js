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

// Bodies after every kind of clause, next to braces that are not bodies.
const WITH_BODY = [
  'method M() {}', 'method M() returns (s: set<int>) {}', 'function F(): set<int> { {} }', 'function F(): map<int, set<int>> { map[] }',
  'lemma L() ensures {1} == {1} {}', 'lemma L(s: set<int>) requires s <= {1, 2} ensures 1 in {1} {}', 'lemma L(c: char) requires c == \'a\' {}',
  'lemma L(x: int) ensures match x { case 0 => true case _ => x != 0 } {}', 'lemma L(m: map<int, int>) requires m == map[1 := 2] {}',
  'method M() decreases * {}', 'function F(x: int): int requires x > 0 decreases x { x }', 'function F(o: object): int reads {o} { 1 }',
  'function F(): multiset<int> ensures F() == multiset{1} { multiset{1} }', 'predicate P(x: int) { x in {1} }', 'lemma {:induction false} L() {}',
  'lemma L(s: seq<int>) ensures forall i {:trigger s[i]} :: 0 <= i < |s| ==> s[i] == s[i] {}', 'function F(): int { 1 } by method { return 1; }',
  'class C { constructor () {} constructor Two() ensures true {} }', 'least predicate P(x: int) { x == 0 || P(x - 1) }', 'method M<T(0)>(x: T) returns (y: T) { y := x; }',
  'lemma L(a: set<int>) ensures |a| <= |a| {}', 'lemma L(a: set<int>) ensures a == {} || |a| > 0 || 1 in a {}',
  'lemma L(a: set<int>) ensures |set x | x in a| == |a| {}', 'lemma L(a: set<int>) ensures forall x | x in a :: |a| >= |{x}| {}',
  'lemma L(a: set<int>) ensures |set x | x in a :: x + 1| <= |a| {}', 'lemma L(a: set<int>) ensures exists x :: x == |a| {}',
  'lemma L() ensures calc { 1; } true {}', 'function F(x: int := 1): (r: int) ensures r == 1 { 1 }', 'lemma L() ensures if true then {1} == {1} else false {}',
];
test('a body is recognised after every kind of clause', () => {
  for (const text of WITH_BODY) assert.deepEqual(problems(`module M {\n${text}\nconst after := {1}\n}`), [], text);
});
test('without its body each of these is refused, whatever follows', () => {
  const NEXT = ['', 'const s := {1}', 'method N() {}', 'type T = int', 'ghost const s := {1}', 'static function G(): int { 1 }', 'datatype D = D {}', 'class C {}',
    '{:induction false}', '/* { } */', '// {}'];
  for (const text of ['method M()', 'method M() returns (n: Never)', 'ghost method M() returns (s: set<int>)', 'function F(): Never', 'predicate P(x: int)',
    'lemma L()', 'lemma L() ensures {1} == {1}', 'lemma L(s: set<int>) requires s > {1}', 'lemma L(x: int) ensures match x { case _ => true }',
    'lemma L(x: int) ensures x in {1}', 'method M() decreases *', 'function F(o: object): int reads {o}', 'lemma L() ensures multiset{1} == multiset{1}',
    'method M() returns (n: Never) requires calc ==#[3] { 1; } true', 'twostate lemma L()', 'least predicate P(x: int)', 'lemma L() ensures calc { 1; } true', 'lemma L() ensures assert true by { } true', 'lemma {:induction false} L()',
    'lemma L(a: set<int>) ensures |a| <= |a|', 'lemma L() ensures |set x: int | {1} == {x}| == 1', 'lemma L(x: bv4) ensures x | {1} == x',
    'lemma L(a: set<int>) ensures a == {} || {1} == a', 'lemma L(a: set<int>) ensures forall x | {x} == a :: {x} == a',
    'lemma L(x: int) ensures x == 1 || x in\n{1}', 'lemma L(f: set<int> -> bool) requires f({1})', 'lemma L() ensures if true then {1} == {1} else {2} == {2}']) {
    for (const next of NEXT) {
      if (next.startsWith('{')) continue;
      for (const [open, close] of [['module M {', '}'], ['class K {', '}'], ['trait K {', '}'], ['', '']]) {
        assert.ok(problems(`${open}\n${text}\n${next}\n${close}`).some((f) => /has no body/.test(f)), `${open} ${text} ${next}`);
      }
    }
  }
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
