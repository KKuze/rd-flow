# TLA+ Check Report — phase-gates

- Status: **passed**
- Last run: 2026-12-20T09:44:55.003Z
- Summary: no error found (5517184 states generated, 367416 distinct)
- Exit code: 0
- Duration: 12.4s

## stdout
```
TLC2 Version 2.19 of 08 August 2024 (rev: 5a47802)
Running breadth-first search Model-Checking with fp 18 and seed 8870790945189802448 with 1 worker on 8 cores with 3641MB heap and 64MB offheap memory [pid: 23724] (Mac OS X 13.5 aarch64, Oracle Corporation 21.0.5 x86_64, MSBDiskFPSet, DiskStateQueue).
Parsing file ./.formal/specs/phase-gates/tla/model.tla
Parsing file $TMPDIR/Naturals.tla
Semantic processing of module Naturals
Semantic processing of module model
Starting... (2026-12-20 18:44:43)
Computing initial states...
Computed 2 initial states...
Finished computing initial states: 4 distinct states generated at 2026-12-20 18:44:43.
Progress(11) at 2026-12-20 18:44:46: 1,305,508 states generated (1,305,508 s/min), 147,847 distinct states found (147,847 ds/min), 54,721 states left on queue.
Model checking completed. No error has been found.
  Estimates of the probability that TLC did not check all reachable states
  because two distinct states had the same fingerprint:
  calculated (optimistic):  val = 1.0E-7
  based on the actual fingerprints:  val = 4.7E-8
5517184 states generated, 367416 distinct states found, 0 states left on queue.
The depth of the complete state graph search is 19.
The average outdegree of the complete state graph is 1 (minimum is 0, the maximum 12 and the 95th percentile is 6).
Finished in 11s at (2026-12-20 18:44:54)

```

## stderr
```
(empty)
```
