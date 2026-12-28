# TLA+ Check Report — phase-gates

- Status: **passed**
- Last run: 2026-12-28T14:37:49.835Z
- Summary: no error found (14875156 states generated, 1042020 distinct)
- Exit code: 0
- Duration: 69.0s

## stdout
```
TLC2 Version 2.19 of 08 August 2024 (rev: 5a47802)
Running breadth-first search Model-Checking with fp 105 and seed 1457286269758151991 with 1 worker on 4 cores with 3040MB heap and 64MB offheap memory [pid: 22409] (Linux 6.18.44-fc-v5796 amd64, Ubuntu 21.0.13.1 x86_64, MSBDiskFPSet, DiskStateQueue).
Parsing file ./.formal/specs/phase-gates/tla/model.tla
Parsing file $TMPDIR/Naturals.tla
Semantic processing of module Naturals
Semantic processing of module model
Starting... (2026-12-28 14:36:41)
Computing initial states...
Computed 2 initial states...
Finished computing initial states: 4 distinct states generated at 2026-12-28 14:36:41.
Progress(9) at 2026-12-28 14:36:44: 517,265 states generated (517,265 s/min), 89,906 distinct states found (89,906 ds/min), 49,006 states left on queue.
Progress(17) at 2026-12-28 14:37:44: 13,724,490 states generated (13,207,225 s/min), 1,012,059 distinct states found (922,153 ds/min), 45,008 states left on queue.
Model checking completed. No error has been found.
  Estimates of the probability that TLC did not check all reachable states
  because two distinct states had the same fingerprint:
  calculated (optimistic):  val = 7.8E-7
  based on the actual fingerprints:  val = 2.2E-8
14875156 states generated, 1042020 distinct states found, 0 states left on queue.
The depth of the complete state graph search is 19.
The average outdegree of the complete state graph is 1 (minimum is 0, the maximum 14 and the 95th percentile is 5).
Finished in 01min 08s at (2026-12-28 14:37:49)

```

## stderr
```
(empty)
```
