---- MODULE model ----
\* A counter two callers share. Small enough to read, large enough to have a
\* parameter, a guard and a choice left to the implementation.
EXTENDS Naturals
CONSTANTS Max, Callers
ASSUME Max \in Nat
VARIABLES n, last
vars == <<n, last>>

TypeOK == n \in 0..Max /\ last \in Callers

Init == n = 0 /\ last \in Callers

Step(c) == /\ n < Max
           /\ n' = n + 1
           /\ last' = c

\* Back to any smaller value: which one is up to the implementation.
Reset == /\ n > 0
         /\ \E m \in 0..(n - 1) : n' = m
         /\ UNCHANGED last

Next == (\E c \in Callers : Step(c)) \/ Reset
Spec == Init /\ [][Next]_vars
Inv == TypeOK
====
