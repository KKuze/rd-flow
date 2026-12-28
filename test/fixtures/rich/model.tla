---- MODULE model ----
EXTENDS Integers, Sequences, FiniteSets, TLC
CONSTANTS N, Users, Nobody
ASSUME NAss == N \in Nat /\ N > 0 /\ Nobody \notin Users
VARIABLES r, q, s, own, match
vars == <<r, q, s, own, match>>
Msg == [from : Users, amt : Nat]
TypeOK == /\ r \in [a : Int, b : Seq(0..9)]
          /\ q \in Seq(Msg) /\ Len(q) <= 2
          /\ s \subseteq 0..9
          /\ s \in SUBSET Nat
          /\ own \in [Users -> Users \cup {Nobody}]
          /\ match \in BOOLEAN
Init == /\ r = [a |-> 0, b |-> <<1, 2>>] /\ q = <<>> /\ s = {} /\ own = [u \in Users |-> Nobody] /\ match = FALSE
Send(u, n) == /\ Len(q) < 2 /\ n > 0
              /\ q' = Append(q, [from |-> u, amt |-> n])
              /\ UNCHANGED <<r, s, own, match>>
Recv == /\ q # <<>>
        /\ LET m == Head(q)
               k(x) == m.amt + x
           IN /\ r' = [r EXCEPT !.a = @ + m.amt - (k(1) - k(0)), !.b[2] = k(1) % 3]
              /\ own' = [own EXCEPT ![m.from] = IF @ = Nobody THEN m.from ELSE Nobody]
              /\ s' = {x \in s : x > 0} \cup {k(j) : j \in 0..0}
        /\ r.a < 3
        /\ q' = Tail(q)
        /\ match' = \E u \in Users : own[u] = u
Drop == \E x \in s : /\ s' = s \ {x}
                     /\ r' = [r EXCEPT !["a"] = CASE x = 1 -> 0 [] OTHER -> x \div 2]
                     /\ UNCHANGED <<q, own, match>>
Next == \/ \E u \in Users, n \in 1..N : Send(u, n)
        \/ Recv
        \/ Drop
        \/ match /\ match' = ~match /\ UNCHANGED <<r, q, s, own>>
Spec == Init /\ [][Next]_vars /\ WF_vars(Recv)
Small == (\A x, y \in s : x = y \/ x # y) /\ r.a <= 5
====
