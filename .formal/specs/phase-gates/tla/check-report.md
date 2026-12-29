# TLA+ Check Report — phase-gates

- Status: **passed**
- Last run: 2026-12-29T18:09:04.646Z
- Summary: no error found (51888044 states generated, 3418800 distinct)
- Exit code: 0
- Duration: 390.7s

## stdout
```
TLC2 Version 2.19 of 08 August 2024 (rev: 5a47802)
Running breadth-first search Model-Checking with fp 45 and seed 5853000946009963523 with 1 worker on 4 cores with 3040MB heap and 64MB offheap memory [pid: 24133] (Linux 6.18.44-fc-v5796 amd64, Ubuntu 21.0.13.1 x86_64, MSBDiskFPSet, DiskStateQueue).
Parsing file ./.formal/specs/phase-gates/tla/model.tla
Parsing file $TMPDIR/rd-flow-tlc-ng2wB4/Naturals.tla
Semantic processing of module Naturals
Semantic processing of module model
Starting... (2026-12-29 18:02:33)
Computing initial states...
Computed 2 initial states...
Finished computing initial states: 4 distinct states generated at 2026-12-29 18:02:34.
Progress(8) at 2026-12-29 18:02:37: 320,304 states generated (320,304 s/min), 63,761 distinct states found (63,761 ds/min), 39,381 states left on queue.
Progress(12) at 2026-12-29 18:03:37: 8,005,666 states generated (7,685,362 s/min), 974,914 distinct states found (911,153 ds/min), 404,660 states left on queue.
Progress(14) at 2026-12-29 18:04:37: 15,899,926 states generated (7,894,260 s/min), 1,647,728 distinct states found (672,814 ds/min), 539,149 states left on queue.
Progress(15) at 2026-12-29 18:05:37: 24,022,504 states generated (8,122,578 s/min), 2,201,540 distinct states found (553,812 ds/min), 553,541 states left on queue.
Progress(15) at 2026-12-29 18:06:37: 31,380,820 states generated (7,358,316 s/min), 2,623,635 distinct states found (422,095 ds/min), 496,180 states left on queue.
Progress(17) at 2026-12-29 18:07:37: 39,612,630 states generated (8,231,810 s/min), 2,992,422 distinct states found (368,787 ds/min), 341,165 states left on queue.
Progress(18) at 2026-12-29 18:08:37: 48,065,262 states generated (8,452,632 s/min), 3,320,475 distinct states found (328,053 ds/min), 136,595 states left on queue.
Model checking completed. No error has been found.
  Estimates of the probability that TLC did not check all reachable states
  because two distinct states had the same fingerprint:
  calculated (optimistic):  val = 9.0E-6
  based on the actual fingerprints:  val = 8.9E-7
The coverage statistics at 2026-12-29 18:09:03
<Init line 121, col 1 to line 121, col 4 of module model>: 4:4
  line 122, col 8 to line 122, col 39 of module model: 1
  line 123, col 8 to line 123, col 46 of module model: 4
  line 124, col 8 to line 124, col 47 of module model: 4
  line 125, col 8 to line 125, col 47 of module model: 4
  line 126, col 8 to line 126, col 47 of module model: 4
  line 129, col 8 to line 129, col 23 of module model: 4
<Edit line 135, col 1 to line 135, col 10 of module model>: 474868:6837600
  line 136, col 8 to line 136, col 21 of module model: 20512800
  |line 136, col 8 to line 136, col 8 of module model: 13675200
  |line 136, col 12 to line 136, col 21 of module model: 13675200
  line 137, col 8 to line 137, col 43 of module model: 6837600
  line 138, col 8 to line 138, col 74 of module model: 6837600
<Ask line 141, col 1 to line 141, col 3 of module model>: 628219:3418800
  line 142, col 8 to line 142, col 21 of module model: 3418800
  line 143, col 8 to line 143, col 75 of module model: 3418800
<Settle line 151, col 1 to line 151, col 22 of module model>: 264352:6837600
  line 152, col 8 to line 152, col 13 of module model: 6837600
  line 153, col 8 to line 153, col 21 of module model: 6837600
  line 154, col 8 to line 154, col 61 of module model: 6837600
  |line 154, col 20 to line 154, col 61 of module model: 6837600
  ||line 154, col 23 to line 154, col 30 of module model: 6837600
  ||line 154, col 37 to line 154, col 47 of module model: 3418800
  |||line 146, col 13 to line 146, col 83 of module model: 3418800
  ||||line 146, col 16 to line 146, col 36 of module model: 3418800
  ||||line 146, col 43 to line 146, col 43 of module model: 218400
  ||||line 146, col 50 to line 146, col 83 of module model: 3200400
  |||line 154, col 43 to line 154, col 46 of module model: 3418800
  ||line 154, col 58 to line 154, col 61 of module model: 3418800
  line 155, col 8 to line 155, col 65 of module model: 6837600
  |line 155, col 20 to line 155, col 65 of module model: 6837600
  ||line 155, col 23 to line 155, col 30 of module model: 6837600
  ||line 155, col 37 to line 155, col 51 of module model: 3418800
  |||line 146, col 13 to line 146, col 83 of module model: 3418800
  ||||line 146, col 16 to line 146, col 36 of module model: 3418800
  ||||line 146, col 43 to line 146, col 43 of module model: 218400
  ||||line 146, col 50 to line 146, col 83 of module model: 3200400
  |||line 155, col 43 to line 155, col 50 of module model: 3418800
  ||line 155, col 58 to line 155, col 65 of module model: 3418800
  line 156, col 8 to line 156, col 64 of module model: 6837600
  |line 156, col 20 to line 156, col 64 of module model: 6837600
  ||line 156, col 23 to line 156, col 30 of module model: 6837600
  ||line 156, col 37 to line 156, col 50 of module model: 3418800
  |||line 146, col 13 to line 146, col 83 of module model: 3418800
  ||||line 146, col 16 to line 146, col 36 of module model: 3418800
  ||||line 146, col 43 to line 146, col 43 of module model: 1014720
  ||||line 146, col 50 to line 146, col 83 of module model: 2404080
  |||line 156, col 43 to line 156, col 49 of module model: 3418800
  ||line 156, col 58 to line 156, col 64 of module model: 3418800
  line 157, col 8 to line 157, col 50 of module model: 6837600
<StartCheck line 161, col 1 to line 161, col 13 of module model>: 500761:1698480
  line 162, col 8 to line 162, col 30 of module model: 8536080
  |line 162, col 8 to line 162, col 17 of module model: 6837600
  |line 162, col 21 to line 162, col 30 of module model: 6837600
  line 163, col 8 to line 163, col 62 of module model: 1698480
  line 164, col 8 to line 164, col 74 of module model: 1698480
<StartBuild line 169, col 1 to line 169, col 10 of module model>: 193811:569800
  line 170, col 8 to line 170, col 14 of module model: 3988600
  |line 170, col 9 to line 170, col 14 of module model: 3418800
  line 171, col 8 to line 171, col 36 of module model: 2279200
  |line 171, col 8 to line 171, col 23 of module model: 1709400
  |line 171, col 27 to line 171, col 36 of module model: 1709400
  line 172, col 8 to line 172, col 74 of module model: 569800
  line 173, col 8 to line 173, col 74 of module model: 569800
<FinishCheck line 177, col 1 to line 177, col 17 of module model>: 619339:22254960
  line 178, col 8 to line 178, col 30 of module model: 53024160
  |line 178, col 8 to line 178, col 17 of module model: 30769200
  |line 178, col 21 to line 178, col 30 of module model: 30769200
  line 190, col 14 to line 190, col 27 of module model: 22254960
  line 191, col 14 to line 191, col 26 of module model: 22254960
  line 192, col 14 to line 192, col 60 of module model: 22254960
  line 193, col 14 to line 193, col 60 of module model: 22254960
  line 194, col 17 to line 194, col 20 of module model: 22254960
  |line 189, col 22 to line 189, col 57 of module model: 22254960
  ||line 189, col 22 to line 189, col 50 of module model: 22254960
  |||line 189, col 22 to line 189, col 43 of module model: 22254960
  ||||line 189, col 22 to line 189, col 35 of module model: 22254960
  ||||line 189, col 40 to line 189, col 43 of module model: 7418320
  |||||line 182, col 22 to line 182, col 46 of module model: 7418320
  ||||||line 106, col 5 to line 107, col 35 of module model: 7418320
  |||||||line 106, col 8 to line 106, col 43 of module model: 7418320
  ||||||||line 106, col 27 to line 106, col 43 of module model: 7887712
  |||||||||line 104, col 24 to line 104, col 72 of module model: 7887712
  ||||||||||line 104, col 24 to line 104, col 41 of module model: 7887712
  ||||||||||line 104, col 46 to line 104, col 72 of module model: 4291952
  |||||||||line 106, col 42 to line 106, col 42 of module model: 7887712
  ||||||||line 106, col 17 to line 106, col 23 of module model: 7418320
  |||||||||line 68, col 12 to line 70, col 72 of module model: 7418320
  ||||||||||line 68, col 17 to line 68, col 53 of module model: 7418320
  ||||||||||line 68, col 70 to line 68, col 76 of module model: 2404080:4808160
  ||||||||||line 69, col 17 to line 69, col 86 of module model: 5014240
  |||||||line 107, col 8 to line 107, col 35 of module model: 1095528
  ||||||line 182, col 33 to line 182, col 34 of module model: 7418320
  ||||||line 182, col 37 to line 182, col 37 of module model: 3968720
  ||||||line 182, col 40 to line 182, col 45 of module model: 7418320
  |||||||line 181, col 22 to line 181, col 34 of module model: 7418320
  ||||||||line 86, col 18 to line 88, col 48 of module model: 7418320
  |||||||||line 86, col 23 to line 86, col 51 of module model: 7418320
  |||||||||line 87, col 23 to line 87, col 50 of module model: 5014240
  |||||||||line 88, col 23 to line 88, col 48 of module model: 2279200
  ||||||||line 181, col 33 to line 181, col 33 of module model: 7418320
  |||line 189, col 48 to line 189, col 50 of module model: 547764
  ||line 189, col 55 to line 189, col 57 of module model: 543564
  |||line 188, col 22 to line 188, col 47 of module model: 543564
  ||||line 188, col 22 to line 188, col 33 of module model: 543564
  |||||line 188, col 22 to line 188, col 25 of module model: 543564
  |||||line 188, col 27 to line 188, col 32 of module model: 543564
  ||||||line 181, col 22 to line 181, col 34 of module model: 543564
  |||||||line 86, col 18 to line 88, col 48 of module model: 543564
  ||||||||line 86, col 23 to line 86, col 51 of module model: 543564
  ||||||||line 87, col 23 to line 87, col 50 of module model: 36204
  ||||||||line 88, col 23 to line 88, col 48 of module model: 4200
  |||||||line 181, col 33 to line 181, col 33 of module model: 543564
  ||||line 188, col 37 to line 188, col 47 of module model: 543564
  line 195, col 24 to line 195, col 38 of module model: 73920
  |line 195, col 33 to line 195, col 38 of module model: 73920
  ||line 181, col 22 to line 181, col 34 of module model: 73920
  |||line 86, col 18 to line 88, col 48 of module model: 73920
  ||||line 86, col 23 to line 86, col 51 of module model: 73920
  ||||line 87, col 23 to line 87, col 50 of module model: 19320
  ||||line 88, col 23 to line 88, col 48 of module model: 2940
  |||line 181, col 33 to line 181, col 33 of module model: 73920
  line 196, col 24 to line 196, col 68 of module model: 73920
  |line 196, col 33 to line 196, col 68 of module model: 73920
  ||line 196, col 36 to line 196, col 39 of module model: 73920
  |||line 182, col 22 to line 182, col 46 of module model: 73920
  ||||line 106, col 5 to line 107, col 35 of module model: 73920
  |||||line 106, col 8 to line 106, col 43 of module model: 73920
  ||||||line 106, col 27 to line 106, col 43 of module model: 93240
  ||||||line 106, col 17 to line 106, col 23 of module model: 73920
  |||||||line 68, col 12 to line 70, col 72 of module model: 73920
  ||||||||line 68, col 17 to line 68, col 53 of module model: 73920
  ||||||||line 68, col 70 to line 68, col 76 of module model: 54600:109200
  ||||||||line 69, col 17 to line 69, col 86 of module model: 19320
  |||||line 107, col 8 to line 107, col 35 of module model: 73920
  ||||line 182, col 33 to line 182, col 34 of module model: 73920
  ||||line 182, col 37 to line 182, col 37 of module model: 73920
  ||||line 182, col 40 to line 182, col 45 of module model: 73920
  |||||line 181, col 22 to line 181, col 34 of module model: 73920
  ||||||line 86, col 18 to line 88, col 48 of module model: 73920
  |||||||line 86, col 23 to line 86, col 51 of module model: 73920
  |||||||line 87, col 23 to line 87, col 50 of module model: 19320
  |||||||line 88, col 23 to line 88, col 48 of module model: 2940
  ||||||line 181, col 33 to line 181, col 33 of module model: 73920
  line 197, col 21 to line 197, col 46 of module model: 22181040
  line 198, col 8 to line 198, col 36 of module model: 22254960
<Enter line 205, col 1 to line 205, col 8 of module model>: 736186:10256400
  line 206, col 8 to line 206, col 35 of module model: 3418800
  |line 206, col 8 to line 206, col 24 of module model: 17094000
  |line 206, col 29 to line 206, col 35 of module model: 20512800
  ||line 206, col 30 to line 206, col 35 of module model: 13675200
  line 207, col 8 to line 207, col 17 of module model: 10256400
  line 208, col 8 to line 208, col 56 of module model: 10256400
  |line 208, col 17 to line 208, col 56 of module model: 10256400
  ||line 208, col 20 to line 208, col 30 of module model: 10256400
  |||line 109, col 16 to line 109, col 42 of module model: 10256400
  ||||line 106, col 5 to line 107, col 35 of module model: 10256400
  |||||line 106, col 8 to line 106, col 43 of module model: 10256400
  ||||||line 106, col 27 to line 106, col 43 of module model: 7157640
  |||||||line 104, col 24 to line 104, col 72 of module model: 7157640
  ||||||||line 104, col 24 to line 104, col 41 of module model: 7157640
  ||||||||line 104, col 46 to line 104, col 72 of module model: 2234400
  |||||||line 106, col 42 to line 106, col 42 of module model: 7157640
  ||||||line 106, col 17 to line 106, col 23 of module model: 10256400
  |||||||line 68, col 12 to line 70, col 72 of module model: 10256400
  ||||||||line 68, col 17 to line 68, col 53 of module model: 10256400
  ||||||||line 68, col 70 to line 68, col 76 of module model: 3418800:6837600
  ||||||||line 69, col 17 to line 69, col 62 of module model: 6837600
  ||||||||line 69, col 71 to line 69, col 86 of module model: 3418800:7157640
  ||||||||line 70, col 17 to line 70, col 72 of module model: 3418800
  |||||line 107, col 8 to line 107, col 35 of module model: 3764040
  ||||||line 107, col 8 to line 107, col 24 of module model: 3764040
  ||||||line 107, col 29 to line 107, col 35 of module model: 345240
  ||||line 109, col 27 to line 109, col 32 of module model: 6837600
  ||||line 109, col 35 to line 109, col 38 of module model: 2133600
  |||line 208, col 29 to line 208, col 29 of module model: 10256400
  line 209, col 8 to line 209, col 69 of module model: 10256400
<Validate line 214, col 1 to line 214, col 14 of module model>: 1260:14400
  line 104, col 24 to line 104, col 41 of module model: 7506480
  |line 104, col 24 to line 104, col 28 of module model: 7477680
  |line 104, col 32 to line 104, col 41 of module model: 7477680
  line 104, col 46 to line 104, col 72 of module model: 2364000
  |line 104, col 46 to line 104, col 49 of module model: 2335200
  |line 104, col 53 to line 104, col 72 of module model: 2335200
  line 106, col 42 to line 106, col 42 of module model: 7477680
  line 106, col 17 to line 106, col 23 of module model: 6837600
  line 107, col 8 to line 107, col 24 of module model: 50400
  line 107, col 29 to line 107, col 35 of module model: 64800
  |line 107, col 30 to line 107, col 35 of module model: 50400
  line 109, col 27 to line 109, col 32 of module model: 6837600
  line 109, col 35 to line 109, col 38 of module model: 2133600
  line 216, col 8 to line 216, col 29 of module model: 12600
  |line 216, col 8 to line 216, col 11 of module model: 25200
  |line 104, col 24 to line 104, col 41 of module model: 14400
  ||line 104, col 24 to line 104, col 28 of module model: 12600
  ||line 104, col 32 to line 104, col 41 of module model: 12600
  |line 104, col 46 to line 104, col 72 of module model: 5400
  ||line 104, col 46 to line 104, col 49 of module model: 3600
  ||line 104, col 53 to line 104, col 72 of module model: 3600
  |line 108, col 24 to line 108, col 29 of module model: 12600
  |line 108, col 32 to line 108, col 35 of module model: 3600
  line 217, col 8 to line 217, col 26 of module model: 14400
  line 218, col 8 to line 218, col 22 of module model: 14400
  line 219, col 8 to line 219, col 69 of module model: 14400
<Inv line 282, col 1 to line 282, col 3 of module model>
  line 283, col 5 to line 288, col 25 of module model: 3418800
  |line 283, col 8 to line 283, col 13 of module model: 3418800
  |line 284, col 8 to line 284, col 31 of module model: 3418800
  ||line 238, col 5 to line 238, col 68 of module model: 3418800
  |||line 238, col 23 to line 238, col 68 of module model: 10256400
  ||||line 238, col 23 to line 238, col 30 of module model: 10256400
  |||||line 108, col 16 to line 108, col 39 of module model: 10256400
  ||||||line 104, col 24 to line 104, col 72 of module model: 10256400
  |||||||line 104, col 24 to line 104, col 41 of module model: 10256400
  |||||||line 104, col 46 to line 104, col 72 of module model: 3118800
  ||||||line 108, col 24 to line 108, col 29 of module model: 10256400
  ||||||line 108, col 32 to line 108, col 35 of module model: 3118800
  |||||line 238, col 29 to line 238, col 29 of module model: 10256400
  ||||line 238, col 35 to line 238, col 68 of module model: 1077240
  |||line 238, col 14 to line 238, col 19 of module model: 3418800
  |line 285, col 8 to line 285, col 27 of module model: 3418800
  ||line 242, col 5 to line 242, col 78 of module model: 3418800
  |||line 242, col 23 to line 242, col 78 of module model: 20512800
  ||||line 242, col 23 to line 242, col 33 of module model: 20512800
  |||||line 109, col 16 to line 109, col 42 of module model: 20512800
  ||||||line 106, col 5 to line 107, col 35 of module model: 20512800
  |||||||line 106, col 8 to line 106, col 43 of module model: 20512800
  ||||||||line 106, col 27 to line 106, col 43 of module model: 18054120
  |||||||||line 104, col 24 to line 104, col 72 of module model: 18054120
  ||||||||||line 104, col 24 to line 104, col 41 of module model: 18054120
  ||||||||||line 104, col 46 to line 104, col 72 of module model: 5636400
  |||||||||line 106, col 42 to line 106, col 42 of module model: 18054120
  ||||||||line 106, col 17 to line 106, col 23 of module model: 20512800
  |||||||||line 68, col 12 to line 70, col 72 of module model: 20512800
  ||||||||||line 68, col 17 to line 68, col 53 of module model: 20512800
  ||||||||||line 68, col 70 to line 68, col 76 of module model: 6837600:13675200
  ||||||||||line 69, col 17 to line 69, col 62 of module model: 13675200
  ||||||||||line 69, col 71 to line 69, col 86 of module model: 10256400:21472920
  ||||||||||line 70, col 17 to line 70, col 72 of module model: 3418800
  |||||||line 107, col 8 to line 107, col 35 of module model: 4134480
  ||||||||line 107, col 8 to line 107, col 24 of module model: 4134480
  ||||||||line 107, col 29 to line 107, col 35 of module model: 715680
  ||||||line 109, col 27 to line 109, col 32 of module model: 17094000
  ||||||line 109, col 35 to line 109, col 38 of module model: 5334000
  |||||line 242, col 32 to line 242, col 32 of module model: 20512800
  ||||line 242, col 38 to line 242, col 78 of module model: 3776640
  |||||line 242, col 57 to line 242, col 78 of module model: 395640
  |||||line 242, col 47 to line 242, col 53 of module model: 3776640
  ||||||line 68, col 12 to line 70, col 72 of module model: 3776640
  |||||||line 68, col 17 to line 68, col 53 of module model: 3776640
  |||||||line 68, col 70 to line 68, col 76 of module model: 320040:640080
  |||||||line 69, col 17 to line 69, col 62 of module model: 3456600
  |||||||line 69, col 71 to line 69, col 86 of module model: 37800:113400
  |||||||line 70, col 17 to line 70, col 72 of module model: 3418800
  ||||||line 242, col 52 to line 242, col 52 of module model: 3776640
  |||line 242, col 14 to line 242, col 19 of module model: 3418800
  |line 286, col 8 to line 286, col 17 of module model: 3418800
  ||line 247, col 5 to line 247, col 57 of module model: 3418800
  |||line 247, col 5 to line 247, col 25 of module model: 3418800
  |||line 247, col 30 to line 247, col 57 of module model: 3047520
  |line 287, col 8 to line 287, col 27 of module model: 3418800
  ||line 251, col 5 to line 251, col 40 of module model: 3418800
  |||line 251, col 5 to line 251, col 22 of module model: 3418800
  |||line 251, col 27 to line 251, col 40 of module model: 302400
  |line 288, col 8 to line 288, col 25 of module model: 3418800
  ||line 255, col 5 to line 255, col 49 of module model: 3418800
  |||line 255, col 5 to line 255, col 10 of module model: 3418800
  |||line 255, col 15 to line 255, col 49 of module model: 1709400
  ||||line 255, col 38 to line 255, col 49 of module model: 8547000
  |||||line 255, col 39 to line 255, col 49 of module model: 8547000
  ||||||line 109, col 16 to line 109, col 42 of module model: 8547000
  |||||||line 106, col 5 to line 107, col 35 of module model: 8547000
  ||||||||line 106, col 8 to line 106, col 43 of module model: 8547000
  |||||||||line 106, col 27 to line 106, col 43 of module model: 9027060
  ||||||||||line 104, col 24 to line 104, col 72 of module model: 9027060
  |||||||||||line 104, col 24 to line 104, col 41 of module model: 9027060
  |||||||||||line 104, col 46 to line 104, col 72 of module model: 2818200
  ||||||||||line 106, col 42 to line 106, col 42 of module model: 9027060
  |||||||||line 106, col 17 to line 106, col 23 of module model: 8547000
  ||||||||||line 68, col 12 to line 70, col 72 of module model: 8547000
  |||||||||||line 68, col 17 to line 68, col 53 of module model: 8547000
  |||||||||||line 68, col 70 to line 68, col 76 of module model: 3418800:6837600
  |||||||||||line 69, col 17 to line 69, col 86 of module model: 5128200
  ||||||||line 107, col 8 to line 107, col 35 of module model: 357840
  |||||||line 109, col 27 to line 109, col 32 of module model: 8547000
  |||||||line 109, col 35 to line 109, col 38 of module model: 2667000
  ||||||line 255, col 48 to line 255, col 48 of module model: 8547000
  ||||line 255, col 24 to line 255, col 34 of module model: 1709400
End of statistics (please note that for performance reasons large models
are best checked with coverage and cost statistics disabled).
51888044 states generated, 3418800 distinct states found, 0 states left on queue.
The depth of the complete state graph search is 21.
The average outdegree of the complete state graph is 1 (minimum is 0, the maximum 15 and the 95th percentile is 5).
Finished in 06min 30s at (2026-12-29 18:09:03)

```

## stderr
```
Picked up JAVA_TOOL_OPTIONS: -Djavax.net.ssl.trustStore=/etc/ssl/certs/java/cacerts -Djavax.net.ssl.trustStoreType=JKS -Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort=43349 -Dhttp.nonProxyHosts=localhost|127.0.0.1|::1|127.*|0.*|::|169.254.*|api.anthropic.com|api-staging.anthropic.com|api-pr-preview.anthropic.com|mcp-proxy.anthropic.com|mcp-proxy-staging.anthropic.com|registry.npmjs.org|jsr.io|npm.jsr.io|pypi.org|files.pythonhosted.org|index.crates.io|proxy.golang.org|host.docker.internal|10.*|172.16.*|172.17.*|172.18.*|172.19.*|172.20.*|172.21.*|172.22.*|172.23.*|172.24.*|172.25.*|172.26.*|172.27.*|172.28.*|172.29.*|172.30.*|172.31.*|192.168.*|100.64.0.0/10|*.svc.cluster.local|*.svc.cluster.local -Djdk.http.auth.tunneling.disabledSchemes= -Djdk.http.auth.proxying.disabledSchemes=
Picked up _JAVA_OPTIONS: -XX:+UnlockDiagnosticVMOptions -XX:DisableIntrinsic=_base64_encodeBlock,_base64_decodeBlock

```
