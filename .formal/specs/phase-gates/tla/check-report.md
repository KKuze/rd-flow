# TLA+ Check Report — phase-gates

- Status: **passed**
- Last run: 2026-12-20T09:35:30.950Z
- Summary: no error found (5517184 states generated, 367416 distinct)
- Exit code: 0
- Duration: 12.8s

## stdout
```
TLC2 Version 2026.12.16.022133 (rev: 7c00e6c)
Running breadth-first search Model-Checking with fp 55 and seed 5392784241854462615 with 1 worker on 8 cores with 3641MB heap and 64MB offheap memory [pid: 19414] (Mac OS X 13.5 aarch64, Oracle Corporation 21.0.5 64bit, MSBDiskFPSet, DiskStateQueue).
Parsing file ./.formal/specs/phase-gates/tla/model.tla
Parsing file $TMPDIR/tlc-7563023866393797051/Naturals.tla (jar:file:./.formal/tools/tla/tla2tools.jar!/tla2sany/StandardModules/Naturals.tla)
Semantic processing of module Naturals
Semantic processing of module model
Linting of module model
Starting... (2026-12-20 18:35:18)
Computing initial states...
Computed 2 initial states...
Finished computing initial states: 4 distinct states generated at 2026-12-20 18:35:18.
Progress(11) at 2026-12-20 18:35:21: 1,139,970 states generated (1,139,970 s/min), 132,537 distinct states found (132,537 ds/min), 50,974 states left on queue.
Model checking completed. No error has been found.
  Estimates of the probability that TLC did not check all reachable states
  because two distinct states had the same fingerprint:
  calculated (optimistic):  val = 1.0E-7
  based on the actual fingerprints:  val = 2.1E-8
5517184 states generated, 367416 distinct states found, 0 states left on queue.
The depth of the complete state graph search is 19.
The average outdegree of the complete state graph is 1 (minimum is 0, the maximum 12 and the 95th percentile is 6).
Finished in 12s at (2026-12-20 18:35:30)

```

## stderr
```
(empty)
```
