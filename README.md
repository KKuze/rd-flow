# rd-flow

[![CI](https://github.com/KKuze/rd-flow/actions/workflows/ci.yml/badge.svg)](https://github.com/KKuze/rd-flow/actions/workflows/ci.yml)

**English** | [日本語](README.ja.md)

rd-flow (Refinement-Driven Flow) helps you find mistakes in the rules of a
feature before you write its code. Where the request can be read in more than
one way, it keeps a question open until someone decides. You describe the
feature as a small set of states and operations, and two established tools
check it:

1. **TLA+** tries every sequence of operations within limits you choose, and
   shows you the steps that break a rule such as "the balance never goes below
   zero".
2. **Dafny** proves that an algorithm for each operation does what the TLA+
   model says.

rd-flow is the command line tool around them. It installs both, translates the
TLA+ model into what Dafny has to prove, refuses to go on while a check is
failing or out of date or a question is open, and tells you when the code or the specification
changed after you finished. It also installs instructions (skills) for Claude
Code, so that an agent can do the steps with you.

It is a prototype: commands and file formats can still change.

## When it helps

| Good fit | Poor fit |
| -------- | -------- |
| Balances, stock, reservations, quotas | Screens and layout |
| Approval steps, order or job states | Plain create/read/update/delete without rules |
| Locks, queues, retries, anything where the order of events matters | Performance, or how an external service behaves |

rd-flow is strict on purpose: every open question and every failing check stops
the work until it is settled, however small it is. If a feature does not need
that, do not use rd-flow for it.

You need to read and write a little TLA+ and Dafny, or let an agent write them
and review the result. Only [part of TLA+](docs/contract.md#supported-tla) can
be translated; rd-flow stops with an error at anything else.

## Install

You need:

- macOS (Apple silicon or Intel) or Linux on x64. The tool installer has no
  Windows or Linux ARM version.
- [Node.js](https://nodejs.org/) 20 or later, `git` and `unzip`
- Java, for TLA+ (CI uses version 21)

rd-flow is not on npm, so install it from this repository:

```bash
git clone https://github.com/KKuze/rd-flow.git
cd rd-flow
npm install
npm link        # makes the `rd-flow` command available
```

If `npm link` is not allowed to write to your system, use an alias instead:
`alias rd-flow="node /path/to/rd-flow/bin/rd-flow.js"`.

Then set up the project you want to use it in:

```bash
cd /path/to/your/project
rd-flow init                              # creates .formal/ and .claude/skills/
rd-flow tools install                     # downloads TLA+ and Dafny into .formal/tools/
echo ".formal/tools/" >> .gitignore       # keep the downloads out of git
```

The downloads are checked against known SHA-256 checksums, and nothing is
installed outside the project. A warning that `dotnet` was not found can be
ignored if `dafny verify` works in the example below.

## Example: an account balance

An account holds between 0 and `Limit`. You can deposit and withdraw. Run this
in the project you just set up:

```bash
rd-flow spec new account --title "Account balance"
rd-flow tla scaffold account
```

### 1. Describe the rules, and let TLA+ look for a mistake

Replace `.formal/specs/account/tla/model.tla` with:

```tla
---- MODULE model ----
EXTENDS Integers

CONSTANT Limit              \* the most one account may hold
ASSUME Limit \in Nat

VARIABLE balance

Init == balance = 0

Deposit(amount) ==
    /\ balance + amount <= Limit
    /\ balance' = balance + amount

Withdraw(amount) ==
    /\ balance' = balance - amount

Next == \E amount \in 1..Limit : Deposit(amount) \/ Withdraw(amount)

Spec == Init /\ [][Next]_balance

Inv == balance \in 0..Limit
====
```

`balance'` is the balance after the operation. `Inv` is the rule that must
always hold.

Replace `.formal/specs/account/tla/model.cfg`, which sets the limits of the
search, with:

```
SPECIFICATION Spec
CONSTANT Limit = 5
INVARIANT Inv
```

Check it:

```console
$ rd-flow tla check account
[rd-flow] TLA+ check status: failed — safety property violated: Invariant Inv is violated. (3 states generated, 3 distinct)
[rd-flow] report: .formal/specs/account/tla/check-report.md
```

The report shows how the rule was broken:

```
State 1: <Initial predicate>
balance = 0

State 2: <Withdraw line 16, col 5 to line 16, col 34 of module model>
balance = -1
```

`Withdraw` never asks whether there is enough money. Add that condition to
`model.tla`:

```tla
Withdraw(amount) ==
    /\ amount <= balance
    /\ balance' = balance - amount
```

```console
$ rd-flow tla check account
[rd-flow] TLA+ check status: passed — no error found (31 states generated, 6 distinct)
[rd-flow] report: .formal/specs/account/tla/check-report.md
```

### 2. Prove the operations with Dafny

```bash
rd-flow dafny scaffold account
```

This translates the model and creates `.formal/specs/account/dafny/spec.dfy`
with one empty method per operation. Replace the three `// TODO` lines, in this
order:

```dafny
// Start
post := State(0);

// Deposit
if amount < 1 || pre.balance + amount > consts.Limit { return TLA.Refused; }
return TLA.Done(State(pre.balance + amount));

// Withdraw
if amount < 1 || amount > pre.balance { return TLA.Refused; }
return TLA.Done(State(pre.balance - amount));
```

Each operation either returns the new state (`Done`) or says that it cannot
happen (`Refused`).

```console
$ rd-flow dafny verify account
[rd-flow] Dafny verify status: verified — 21 verified, 0 errors; contract agrees with TLC on 6 states and 30 steps
[rd-flow] report: .formal/specs/account/dafny/proof-report.md
```

Try a mistake: drop `amount > pre.balance`, so that too much can be withdrawn, or
write `amount >= pre.balance`, so that the last withdrawal is refused. Either way
the status becomes `failed` and the report points at the method. Put it back and
verify again before you go on.

### 3. Write the code and connect it

Write the feature in your own language, here as `src/account.js`:

```js
export const openAccount = () => 0;

export function deposit(balance, amount, limit) {
  if (amount < 1 || balance + amount > limit) throw new Error('not possible');
  return balance + amount;
}

export function withdraw(balance, amount) {
  if (amount < 1 || amount > balance) throw new Error('not possible');
  return balance - amount;
}
```

```bash
rd-flow impl scaffold account
```

In `.formal/specs/account/implementation/mapping.md`, replace each
`(file:lineno)` to say which code belongs to which part of the specification:

```
| `tla/model.tla::Inv`         | src/account.js::deposit     |       |
| `dafny/spec.dfy::Start`      | src/account.js::openAccount |       |
| `dafny/spec.dfy::Deposit`    | src/account.js::deposit     |       |
| `dafny/spec.dfy::Withdraw`   | src/account.js::withdraw    |       |
```

A line works too, as in `src/account.js:3`.

`validate` also wants the purpose, the requirements and the plan in words, with
no template line left. Short is fine:

```bash
cd .formal/specs/account
echo "Keep an account from being overdrawn or going over its limit." > brief.md
cat > requirements.md <<'EOF'
- F1. A deposit adds to the balance, a withdrawal takes from it.
- F2. An operation that would break INV1 is refused.
- INV1. The balance stays between 0 and the limit.
EOF
echo "src/account.js has one function per operation, with a test for each rule." > implementation/plan.md
cd -
```

```console
$ rd-flow validate account
[rd-flow] validation status: passed — see .formal/specs/account/validation-report.md
```

The specification is now closed. If `src/account.js` changes later, `validate`
fails until you confirm that code and specification still match:

```console
$ rd-flow validate account
[rd-flow] validation status: blocked — see .formal/specs/account/validation-report.md
[rd-flow] ERROR src/account.js changed since the spec was closed (mapping.md:5, 6, 7, 8) — check that spec and code still belong together, then run `rd-flow validate account --accept-code`
```

### What this example shows, and what it does not

| Checked | How far |
| ------- | ------- |
| The balance stays between 0 and `Limit` | By TLA+, in every state the model can reach with `Limit = 5`. Not proved for other limits. |
| Each Dafny method does what the model says | Proved for every `Limit`, every amount and every balance between 0 and `Limit`: it does the operation when the model allows it, and refuses only when it does not. |
| The mapping is complete and nothing changed since | Every operation has a row pointing at an existing place in the code, and the files are the ones you confirmed. Whether the row is true is for you to judge. |

Not checked:

- **That `src/account.js` is correct.** You wrote it by hand; rd-flow only
  records that you matched it to the specification. Test it as usual, or
  generate code from the proved methods with `rd-flow dafny build`.
- **That the model says what you meant.** A rule you did not write down is not
  checked. [Questions](#when-the-request-is-ambiguous) help only with what
  somebody thought to ask.
- **The translation from TLA+ to Dafny itself.** It is compared with TLA+'s own
  results on every `dafny verify`. That is a test, not a proof.

[docs/contract.md](docs/contract.md) has the details.

## When the request is ambiguous

"A withdrawal can be cancelled" does not say what happens to a withdrawal that
is cancelled twice. Rather than guess, record a question. It needs an example
that shows where the readings differ:

```console
$ rd-flow question add account --ask "What happens when a withdrawal is cancelled twice?" --example "Balance 100, withdraw 30, cancel, cancel again" --option "The second cancel is refused; the balance is 100" --option "Both count; the balance is 130" --recommend 1
[rd-flow] Q1 recorded; gates from dafny-refine on stay closed until it is settled
```

You can go on writing and checking the TLA+ model, but no further, until the
person who owns the requirement has decided:

```console
$ rd-flow question answer account Q1 --text "The second cancel is refused" --by accounting
[rd-flow] Q1 answered
```

The model was checked before that was known, so its TLA+ result no longer counts.
Change the model if the answer calls for it, and run `tla check` again.
`validate` then makes sure that `requirements.md` cites `Q1`. The installed
skills tell an agent to look for such questions, show them to you and wait.
rd-flow cannot notice a question that nobody asked, and it cannot tell whether
an answer really came from you.

## Everyday commands

```bash
rd-flow status account      # where a specification stands, as JSON
rd-flow question list account   # what was asked, and what was decided
rd-flow gate account        # exit code 1 if it is not ready to implement
rd-flow dafny build account --target py   # generate code (cs, java, go, js, py, cpp, rs)
rd-flow help                # everything else
```

- `tla check` fails not only when a rule is broken, but also when an action of
  the model never happens, because then nothing was checked about it.
- A step opens only when the checks before it have passed and no question is
  open. A result is out of date once a checked file, rd-flow or one of the tools
  changes, or a question is answered, until you run the check again.
- `--force` skips a check for one command and records that you did. It does not
  skip an open question.
- Checks and `validate` exit with 1 unless they succeed, so they work in CI. A
  missing tool counts as `skipped`, which is not a success.
- Generated code counts only if a row of `mapping.md` cites it. It then has to
  come from a current build, or `validate` fails. JavaScript output needs the
  npm package `bignumber.js` in your project when it runs.

[docs/workflow.md](docs/workflow.md) describes every step.

## Use it with an AI agent

`rd-flow init` puts one skill per step into `.claude/skills/`, which Claude Code
reads by itself. To let an agent call rd-flow as tools rather than as shell
commands, add its MCP server, from your project:

```bash
claude mcp add rd-flow -- node /path/to/rd-flow/bin/rd-flow.js mcp
```

[docs/mcp-boundaries.md](docs/mcp-boundaries.md) lists the tools and how to set
up other clients.

## Update from an earlier version

Update rd-flow itself:

```bash
cd /path/to/rd-flow
git pull
npm install
```

Then, in each project that uses it:

```bash
rd-flow init --force
rd-flow tools install --tool tla --force
```

`init --force` replaces the copied files in `.formal/settings/` and
`.claude/skills/`. If you edited them, commit first so that you can bring your
changes back. Without `--force`, `init` keeps them and lists those that differ
from the new version. Your specifications are not touched.

Results from before the update no longer count if the update changed how rd-flow
checks. `rd-flow status` shows which. Run the checks again, and close the
specification again; it may ask for things earlier versions did not:

```bash
rd-flow tla check <name>
rd-flow dafny verify <name>
rd-flow validate <name>
```

**If a specification has a `dafny/spec.dfy` without `TLA.Done` and
`TLA.Refused`**, its earlier proof no longer counts: the contract now comes from
the TLA+ model, and each operation also decides whether it can happen. Set the
old file aside, move its bodies into a new one, and turn what an operation
`requires` into a check that returns `TLA.Refused`:

```bash
rd-flow tla check <name>
mv .formal/specs/<name>/dafny/spec.dfy .formal/specs/<name>/dafny/spec.dfy.old
rd-flow dafny scaffold <name>
# copy the bodies and lemmas you still need into the new spec.dfy
rd-flow dafny verify <name>
```

## What is in your project

```
.formal/
  config.json          timeouts and bookkeeping
  settings/            templates for new files, and rules; yours to adapt
  specs/<name>/        one folder per specification: requirements, tla/, dafny/,
                       implementation/, reports and status
  steering/            optional notes for the whole project
  tools/               TLA+ and Dafny (do not commit)
.claude/skills/        instructions for Claude Code
```

## Working on rd-flow itself

rd-flow has three runtime dependencies: [`yaml`](https://www.npmjs.com/package/yaml)
for `manifest.yaml`, [`@modelcontextprotocol/server`](https://www.npmjs.com/package/@modelcontextprotocol/server)
for `rd-flow mcp`, and [`bignumber.js`](https://www.npmjs.com/package/bignumber.js),
which Dafny's compiled output needs when the contract is compared with TLA+.

```bash
npm test                  # unit + integration, no TLA+ or Dafny needed
npm run smoke:all         # the command line tool, end to end
npm run test:conformance  # the proved Dafny spec gives the same answers as the code
npm run test:formal       # contract translation, with the real TLA+ and Dafny
npm run verify:formal     # re-checks the committed specifications, on a temporary copy
```

`test:formal` and `verify:formal` need Java, and TLA+ and Dafny in this checkout
(`node bin/rd-flow.js tools install`). CI runs all of these on every pull request
and every push to `main`.

rd-flow checks its own rules with rd-flow: which step may start when, and when
a result is out of date. That specification is
[`.formal/specs/phase-gates`](.formal/specs/phase-gates). A pull request that
edits a file cited in its `mapping.md` (most of `src/services/`) fails CI until
someone checks that the rows still hold, runs
`rd-flow validate phase-gates --accept-code` and commits the result.

[docs/architecture.md](docs/architecture.md) explains how the code is organised.

## License

[MIT](LICENSE)
