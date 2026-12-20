---------------------------- MODULE model ----------------------------
(*
  Abstract model of rd-flow's phase gates and check staleness.
  Spec: `phase-gates` — see requirements.md for F*/INV* references.

  What is modelled
  ----------------
  - Two input files: the TLA+ model ("tla" = model.tla + model.cfg) and the
    Dafny spec ("dfy"). Their content is a value from `Contents`; equal
    content == equal hash (content-addressed, no collisions).
  - Three checks: "tla" (TLC), "dafny" (dafny verify), "build" (dafny build).
    A run is split into Start (inputs hashed) and Finish (verdict recorded),
    so edits and other runs can interleave (NF1, NF2).
  - Verdicts are nondeterministic. "failed" represents every non-passing
    verdict the gates treat alike (failed / error / timeout); "skipped" is
    kept distinct because validate tolerates a skipped build.
  - Phase transitions, explicit (scaffold / advance / build start, gated,
    --force allowed) and automatic (a passing check moves the phase on).

  Knob
  ----
  AutoAdvanceGated = FALSE reproduces the code as of PR #5, where automatic
  transitions ignore the target phase's gate. TRUE is the fixed design.
*)

EXTENDS Naturals

CONSTANTS
    Contents,          \* distinct file contents, e.g. {c0, c1}
    None,              \* model value: no hash recorded / no run in flight
    AutoAdvanceGated   \* see "Knob" above

Files  == {"tla", "dfy"}
Checks == {"tla", "dafny", "build"}
Input  == [c \in Checks |-> IF c = "tla" THEN "tla" ELSE "dfy"]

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
    running,   \* running[c]: content snapshot of an in-flight run, or None
    phase,     \* manifest.current_phase
    entry      \* ghost: how `phase` was entered: "open" | "forced" | "unchecked"

vars == <<content, status, hash, examined, running, phase, entry>>

\* F2, evaluated against arbitrary (status, hash) maps so actions can test
\* the post-state before committing to it.
FreshIn(st, h, c)   == st[c] = Passing[c] /\ h[c] = content[Input[c]]
GateOpenIn(st, h, p) == \A c \in Gate(p) : FreshIn(st, h, c)
Fresh(c)    == FreshIn(status, hash, c)
GateOpen(p) == GateOpenIn(status, hash, p)

TypeOK ==
    /\ content  \in [Files -> Contents]
    /\ status   \in [Checks -> Statuses]
    /\ hash     \in [Checks -> Contents \cup {None}]
    /\ examined \in [Checks -> Contents \cup {None}]
    /\ running  \in [Checks -> Contents \cup {None}]
    /\ phase    \in Phases
    /\ entry    \in {"open", "forced", "unchecked"}

Init ==
    /\ content  \in [Files -> Contents]
    /\ status   = [c \in Checks |-> "pending"]
    /\ hash     = [c \in Checks |-> None]
    /\ examined = [c \in Checks |-> None]
    /\ running  = [c \in Checks |-> None]
    /\ phase    = "tla-model"
    /\ entry    = "open"

-----------------------------------------------------------------------------
\* Actions

\* NF1: the user edits a file at any time, even mid-run.
Edit(f) ==
    /\ \E v \in Contents \ {content[f]} : content' = [content EXCEPT ![f] = v]
    /\ UNCHANGED <<status, hash, examined, running, phase, entry>>

\* `rd-flow tla check` / `rd-flow dafny verify`: never gated. F1: inputs are
\* hashed when the run starts.
StartCheck(c) ==
    /\ c \in {"tla", "dafny"}
    /\ running[c] = None
    /\ running' = [running EXCEPT ![c] = content[Input[c]]]
    /\ UNCHANGED <<content, status, hash, examined, phase, entry>>

\* `rd-flow dafny build [--force]`: enforceGate("dafny-build") before the run.
\* With --force the build also starts through a closed gate.
StartBuild ==
    /\ running["build"] = None
    /\ running' = [running EXCEPT !["build"] = content["dfy"]]
    /\ UNCHANGED <<content, status, hash, examined, phase, entry>>

\* Verdict arrives; manifest records it with the *start* snapshot hash, then
\* the code may move the phase forward automatically (F5).
FinishCheck(c) ==
    /\ running[c] # None
    /\ \E v \in Verdicts(c) :
         LET st     == [status EXCEPT ![c] = v]
             h      == [hash   EXCEPT ![c] = running[c]]
             target == AutoTarget(c)
             open   == GateOpenIn(st, h, target)
             \* The finishing check must itself be fresh (Dafny finding D1):
             \* implement does not gate on the optional build.
             own    == FreshIn(st, h, c)
             \* Automatic transitions only move forward: re-running an upstream
             \* check must not pull the spec back (dogfooding finding D2).
             fwd    == Rank[target] > Rank[phase]
             move   == v = Passing[c] /\ (AutoAdvanceGated => (open /\ own /\ fwd))
         IN /\ status'   = st
            /\ hash'     = h
            /\ examined' = [examined EXCEPT ![c] = running[c]]
            /\ running'  = [running  EXCEPT ![c] = None]
            /\ IF move
                 THEN /\ phase' = target
                      /\ entry' = IF open THEN "open" ELSE "unchecked"
                 ELSE UNCHANGED <<phase, entry>>
    /\ UNCHANGED content

\* F4: `tla scaffold`, `dafny scaffold`, `impl scaffold`, `advance <p>`.
\* A closed gate is refused unless --force, which records an override.
Enter(p) ==
    /\ phase' = p
    /\ entry' = IF GateOpen(p) THEN "open" ELSE "forced"
    /\ UNCHANGED <<content, status, hash, examined, running>>

\* F6: `rd-flow validate` closes the spec when its gate is open and no
\* attempted build ended unsuccessfully ("skipped" / "pending" are tolerated).
Validate ==
    /\ GateOpen("validate")
    /\ status["build"] # "failed"
    /\ phase' = "validate"
    /\ entry' = "open"
    /\ UNCHANGED <<content, status, hash, examined, running>>

Next ==
    \/ \E f \in Files  : Edit(f)
    \/ \E c \in Checks : StartCheck(c) \/ FinishCheck(c)
    \/ StartBuild
    \/ \E p \in Phases : Enter(p)
    \/ Validate

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
\* Safety properties (requirements.md INV1–INV3)

\* INV1: a fresh check examined exactly the content currently on disk.
NoCreditForUnseenContent ==
    \A c \in Checks : Fresh(c) => examined[c] = content[Input[c]]

\* INV2: only passing verdicts open a gate.
NonPassingNeverOpens ==
    \A p \in Phases : GateOpen(p) => \A c \in Gate(p) : status[c] = Passing[c]

\* INV3: a gated phase was entered with its gate open, or via a recorded
\* --force override — never silently.
EntrySound ==
    phase \in GatedPhases => entry \in {"open", "forced"}

\* D1 (action property): a check that moves the phase on finishing is itself
\* fresh afterwards — e.g. a build of an outdated spec.dfy never carries the
\* spec into implement. Checked as PROPERTY in model.cfg.
AutoAdvanceOwnFresh ==
    [][\A c \in Checks :
         (running[c] # None /\ running'[c] = None /\ phase' # phase)
            => FreshIn(status', hash', c)]_vars

\* D2 (action property): finishing a check never moves the phase backwards.
AutoAdvanceNeverRegresses ==
    [][\A c \in Checks :
         (running[c] # None /\ running'[c] = None) => Rank[phase'] >= Rank[phase]]_vars

Inv ==
    /\ TypeOK
    /\ NoCreditForUnseenContent
    /\ NonPassingNeverOpens
    /\ EntrySound

=============================================================================
