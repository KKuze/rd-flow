---------------------------- MODULE model ----------------------------
(*
  Abstract model of rd-flow's phase gates and check staleness.
  Spec: `phase-gates` — see requirements.md for F*/INV* references.

  What is modelled
  ----------------
  - Two groups of input files: everything under tla/ ("tla") and the Dafny
    sources ("dfy"). Their content is a value from `Contents`; equal
    content == equal hash (content-addressed, no collisions). The content of
    a group includes the tools that read it (rd-flow's own rules, TLC, Dafny):
    replacing one is an edit like any other.
  - What each check reads (`Reads`): TLC the TLA+ files; `dafny verify` both,
    because the contract it proves is derived from the TLA+ model; `dafny
    build` the Dafny sources.
  - Three checks: "tla" (TLC), "dafny" (dafny verify), "build" (dafny build).
    A run is split into Start (inputs hashed) and Finish (verdict recorded),
    so edits and other runs can interleave (NF1, NF2).
  - Verdicts are nondeterministic (and a parameter of the action, so an
    implementation has to cope with each of them). "failed" represents every non-passing
    verdict the gates treat alike (failed / error / timeout); "skipped" is
    kept distinct because that is what a missing tool gives.
  - Phase transitions, explicit (scaffold / advance / build start, gated,
    --force allowed) and automatic (a passing check moves the phase on).
  - Questions about the requirements, reduced to whether any is open. Asking
    and settling can happen at any time, also during a run. What TLC read
    before an answer counts as `Outdated` from then on, whatever it was.

  Dropping `open` from `move` in FinishCheck reproduces the code as of PR #5,
  where automatic transitions ignored the target phase's gate.
*)

EXTENDS Naturals

CONSTANTS
    Contents,          \* distinct file contents, e.g. {c0, c1}
    None,              \* model value: this file was not read
    Outdated           \* model value: read before a question was answered

ASSUME None \notin Contents /\ Outdated \notin Contents /\ None # Outdated

Files  == {"tla", "dfy"}
Checks == {"tla", "dafny", "build"}
Reads  == [c \in Checks |->
             CASE c = "tla"   -> {"tla"}
               [] c = "dafny" -> {"tla", "dfy"}
               [] c = "build" -> {"dfy"}]

\* What a run of c hashes: the content of the files it reads.
Snapshot(files, c) == [f \in Files |-> IF f \in Reads[c] THEN files[f] ELSE None]
NoSnapshot         == [f \in Files |-> None]   \* no hash recorded / no run
BeforeAnswer       == [f \in Files |-> IF f = "tla" THEN Outdated ELSE None]
Snapshots          == [Files -> Contents \cup {None, Outdated}]

Passing == [c \in Checks |->
              CASE c = "tla"   -> "passed"
                [] c = "dafny" -> "verified"
                [] c = "build" -> "built"]
NonPassing  == {"failed", "skipped"}
Verdicts(c) == {Passing[c]} \cup NonPassing
Statuses    == {"pending"} \cup NonPassing \cup {Passing[c] : c \in Checks}

\* "tla-model" stands for every ungated phase (discovery, requirements, ...).
Phases == {"tla-model", "dafny-refine", "dafny-prove",
           "dafny-build", "implement", "validate"}

\* F3 — mirrors integrity.js GATES.
Gate(p) == CASE p \in {"dafny-refine", "dafny-prove"}             -> {"tla"}
             [] p \in {"dafny-build", "implement", "validate"}     -> {"tla", "dafny"}
             [] OTHER                                              -> {}
GatedPhases == {p \in Phases : Gate(p) # {}}

\* F7: only `Validate` enters this one.
Enterable == Phases \ {"validate"}

\* Workflow order ("tla-model" stands for every ungated phase).
Rank == [p \in Phases |->
           CASE p = "tla-model"    -> 0
             [] p = "dafny-refine" -> 1
             [] p = "dafny-prove"  -> 2
             [] p = "dafny-build"  -> 3
             [] p = "implement"    -> 4
             [] p = "validate"     -> 5]

\* Phase a passing check moves to automatically (tla.js / dafny.js).
AutoTarget(c) == CASE c = "tla"   -> "dafny-refine"
                   [] c = "dafny" -> "dafny-build"
                   [] c = "build" -> "implement"

VARIABLES
    content,   \* content[f]: what is on disk now
    status,    \* status[c]: recorded verdict (manifest.checks.<c>.status)
    hash,      \* hash[c]: recorded input hash (manifest.checks.<c>.inputs_hash)
    examined,  \* ghost: content the last completed run of c actually checked
    running,   \* running[c]: content snapshot of an in-flight run, or NoSnapshot
    phase,     \* manifest.current_phase
    entry,     \* ghost: how `phase` was entered: "open" | "forced" | "unchecked"
    asking     \* some entry of manifest.questions is open

vars == <<content, status, hash, examined, running, phase, entry, asking>>

\* F2, evaluated against arbitrary (status, hash) maps so actions can test
\* the post-state before committing to it.
FreshIn(st, h, c)   == st[c] = Passing[c] /\ h[c] = Snapshot(content, c)
GateOpenIn(st, h, p) ==
    /\ \A c \in Gate(p) : FreshIn(st, h, c)
    /\ p \in GatedPhases => ~asking   \* F8
Fresh(c)    == FreshIn(status, hash, c)
GateOpen(p) == GateOpenIn(status, hash, p)

TypeOK ==
    /\ content  \in [Files -> Contents]
    /\ status   \in [Checks -> Statuses]
    /\ hash     \in [Checks -> Snapshots]
    /\ examined \in [Checks -> Snapshots]
    /\ running  \in [Checks -> Snapshots]
    /\ phase    \in Phases
    /\ entry    \in {"open", "forced", "unchecked"}
    /\ asking   \in BOOLEAN

Init ==
    /\ content  \in [Files -> Contents]
    /\ status   = [c \in Checks |-> "pending"]
    /\ hash     = [c \in Checks |-> NoSnapshot]
    /\ examined = [c \in Checks |-> NoSnapshot]
    /\ running  = [c \in Checks |-> NoSnapshot]
    /\ phase    = "tla-model"
    /\ entry    = "open"
    /\ asking   = FALSE

-----------------------------------------------------------------------------
\* Actions

\* NF1: the user edits a file at any time, even mid-run.
Edit(f, v) ==
    /\ v # content[f]
    /\ content' = [content EXCEPT ![f] = v]
    /\ UNCHANGED <<status, hash, examined, running, phase, entry, asking>>

\* F8: `rd-flow question add`, also while others are open.
Ask ==
    /\ asking' = TRUE
    /\ UNCHANGED <<content, status, hash, examined, running, phase, entry>>

\* What TLC has read, or is reading, no longer counts.
Lapse(m) == IF m["tla"] = NoSnapshot THEN m ELSE [m EXCEPT !["tla"] = BeforeAnswer]

\* `rd-flow question answer` / `withdraw`; `left`: others are still open.
\* F9: after an answer the model has to be checked again, also when it stays
\* as it is. Withdrawing decides nothing, so nothing lapses.
Settle(left, answered) ==
    /\ asking
    /\ asking' = left
    /\ hash'     = IF answered THEN Lapse(hash)     ELSE hash
    /\ examined' = IF answered THEN Lapse(examined) ELSE examined
    /\ running'  = IF answered THEN Lapse(running)  ELSE running
    /\ UNCHANGED <<content, status, phase, entry>>

\* `rd-flow tla check` / `rd-flow dafny verify`: never gated. F1: inputs are
\* hashed when the run starts.
StartCheck(c) ==
    /\ running[c] = NoSnapshot
    /\ running' = [running EXCEPT ![c] = Snapshot(content, c)]
    /\ UNCHANGED <<content, status, hash, examined, phase, entry, asking>>

\* `rd-flow dafny build [--force]`: enforceGate("dafny-build") before the run.
\* With --force the build also starts through a gate that a check keeps
\* closed, but not while a question is open (F8).
StartBuild ==
    /\ ~asking
    /\ running["build"] = NoSnapshot
    /\ running' = [running EXCEPT !["build"] = Snapshot(content, "build")]
    /\ UNCHANGED <<content, status, hash, examined, phase, entry, asking>>

\* Verdict v arrives; manifest records it with the *start* snapshot hash, then
\* the code may move the phase forward automatically (F5).
FinishCheck(c, v) ==
    /\ running[c] # NoSnapshot
    /\ LET st     == [status EXCEPT ![c] = v]
           h      == [hash   EXCEPT ![c] = running[c]]
           target == AutoTarget(c)
           open   == GateOpenIn(st, h, target)
           \* The finishing check must itself be fresh (Dafny finding D1):
           \* implement does not gate on the optional build.
           own    == FreshIn(st, h, c)
           \* Automatic transitions only move forward: re-running an upstream
           \* check must not pull the spec back (dogfooding finding D2).
           fwd    == Rank[target] > Rank[phase]
           move   == v = Passing[c] /\ open /\ own /\ fwd
       IN /\ status'   = st
          /\ hash'     = h
          /\ examined' = [examined EXCEPT ![c] = running[c]]
          /\ running'  = [running  EXCEPT ![c] = NoSnapshot]
          /\ IF move
               THEN /\ phase' = target
                    /\ entry' = IF open THEN "open" ELSE "unchecked"
               ELSE UNCHANGED <<phase, entry>>
    /\ UNCHANGED <<content, asking>>

\* A scaffold run in a later phase than its own takes no step here: it leaves
\* the phase alone.
\* F4: `tla scaffold`, `dafny scaffold`, `impl scaffold`, `advance <p>`.
\* A closed gate is refused unless --force, which records an override. A
\* question is not passed by --force (F8). Never to `validate`, not even with --force (F7).
Enter(p) ==
    /\ p \in GatedPhases => ~asking
    /\ phase' = p
    /\ entry' = IF GateOpen(p) THEN "open" ELSE "forced"
    /\ UNCHANGED <<content, status, hash, examined, running, asking>>

\* F6: `rd-flow validate`, the only way into this phase, closes the spec when its gate is open. `uses`:
\* the mapped code includes the output of `dafny build`, which then has to be
\* fresh; otherwise nothing about the build matters.
Validate(uses) ==
    /\ GateOpen("validate")
    /\ uses => Fresh("build")
    /\ phase' = "validate"
    /\ entry' = "open"
    /\ UNCHANGED <<content, status, hash, examined, running, asking>>

Next ==
    \/ \E f \in Files, v \in Contents : Edit(f, v)
    \/ Ask
    \/ \E left, answered \in BOOLEAN : Settle(left, answered)
    \/ \E c \in {"tla", "dafny"} : StartCheck(c)
    \/ StartBuild
    \/ \E c \in Checks : \E v \in Verdicts(c) : FinishCheck(c, v)
    \/ \E p \in Enterable : Enter(p)
    \/ \E uses \in BOOLEAN : Validate(uses)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
\* Safety properties (requirements.md INV1–INV6)

\* INV1: a fresh check examined exactly the content currently on disk.
NoCreditForUnseenContent ==
    \A c \in Checks : Fresh(c) => examined[c] = Snapshot(content, c)

\* INV2: only passing verdicts open a gate.
NonPassingNeverOpens ==
    \A p \in Phases : GateOpen(p) => \A c \in Gate(p) : status[c] = Passing[c]

\* INV3: a gated phase was entered with its gate open, or via a recorded
\* --force override — never silently.
EntrySound ==
    phase \in GatedPhases => entry \in {"open", "forced"}

\* INV4: a spec is closed only through its gate, never by an override.
ClosedOnlyByValidate ==
    phase = "validate" => entry = "open"

\* INV5: while a question is open, every gate is closed.
OpenQuestionCloses ==
    asking => \A p \in GatedPhases : ~GateOpen(p)

\* INV5 as an action property: no step enters a gated phase then, forced or
\* not. Covers automatic transitions and `validate` too.
NoEntryWhileAsking ==
    [][(asking /\ <<phase, entry>>' # <<phase, entry>>) => phase' \notin GatedPhases]_vars

\* INV6 (action property): an answer closes every gate, and a TLA+ run that
\* started before it will not open one.
AnswerNeedsNewCheck ==
    [][\A left \in BOOLEAN : Settle(left, TRUE) =>
         /\ (\A p \in GatedPhases : ~GateOpen(p))'
         /\ running'["tla"] # Snapshot(content, "tla")]_vars

\* D1 (action property): a check that moves the phase on finishing is itself
\* fresh afterwards — e.g. a build of an outdated spec.dfy never carries the
\* spec into implement. Checked as PROPERTY in model.cfg.
AutoAdvanceOwnFresh ==
    [][\A c \in Checks :
         (running[c] # NoSnapshot /\ running'[c] = NoSnapshot /\ phase' # phase)
            => FreshIn(status', hash', c)]_vars

\* D2 (action property): finishing a check never moves the phase backwards.
AutoAdvanceNeverRegresses ==
    [][\A c \in Checks :
         (running[c] # NoSnapshot /\ running'[c] = NoSnapshot) => Rank[phase'] >= Rank[phase]]_vars

Inv ==
    /\ TypeOK
    /\ NoCreditForUnseenContent
    /\ NonPassingNeverOpens
    /\ EntrySound
    /\ ClosedOnlyByValidate
    /\ OpenQuestionCloses

=============================================================================
