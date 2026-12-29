# TLA+ Check Report — phase-gates

- Status: **passed**
- Last run: 2026-12-29T16:41:27.406Z
- Summary: no error found (51882644 states generated, 3418800 distinct)
- Exit code: 0
- Duration: 326.9s

## stdout
```
TLC2 Version 2.19 of 08 August 2024 (rev: 5a47802)
Running breadth-first search Model-Checking with fp 99 and seed 6283091208501947201 with 1 worker on 4 cores with 3040MB heap and 64MB offheap memory [pid: 29143] (Linux 6.18.44-fc-v5796 amd64, Ubuntu 21.0.13.1 x86_64, MSBDiskFPSet, DiskStateQueue).
Parsing file ./.formal/specs/phase-gates/tla/model.tla
Parsing file $TMPDIR/rd-flow-tlc-1WHkgD/Naturals.tla
Semantic processing of module Naturals
Semantic processing of module model
Starting... (2026-12-29 16:36:01)
Computing initial states...
Computed 2 initial states...
Finished computing initial states: 4 distinct states generated at 2026-12-29 16:36:01.
Progress(8) at 2026-12-29 16:36:04: 314,929 states generated (314,929 s/min), 62,808 distinct states found (62,808 ds/min), 38,840 states left on queue.
Progress(13) at 2026-12-29 16:37:04: 9,014,456 states generated (8,699,527 s/min), 1,071,611 distinct states found (1,008,803 ds/min), 431,542 states left on queue.
Progress(14) at 2026-12-29 16:38:04: 18,677,077 states generated (9,662,621 s/min), 1,846,006 distinct states found (774,395 ds/min), 551,692 states left on queue.
Progress(15) at 2026-12-29 16:39:04: 28,146,375 states generated (9,469,298 s/min), 2,434,446 distinct states found (588,440 ds/min), 517,879 states left on queue.
Progress(16) at 2026-12-29 16:40:04: 37,751,740 states generated (9,605,365 s/min), 2,910,987 distinct states found (476,541 ds/min), 377,845 states left on queue.
Progress(18) at 2026-12-29 16:41:04: 48,316,145 states generated (10,564,405 s/min), 3,330,024 distinct states found (419,037 ds/min), 129,906 states left on queue.
Model checking completed. No error has been found.
  Estimates of the probability that TLC did not check all reachable states
  because two distinct states had the same fingerprint:
  calculated (optimistic):  val = 9.0E-6
  based on the actual fingerprints:  val = 5.8E-7
51882644 states generated, 3418800 distinct states found, 0 states left on queue.
The depth of the complete state graph search is 21.
The average outdegree of the complete state graph is 1 (minimum is 0, the maximum 15 and the 95th percentile is 5).
Finished in 05min 26s at (2026-12-29 16:41:26)

```

## stderr
```
Picked up JAVA_TOOL_OPTIONS: -Djavax.net.ssl.trustStore=/etc/ssl/certs/java/cacerts -Djavax.net.ssl.trustStoreType=JKS -Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort=38531 -Dhttp.nonProxyHosts=localhost|127.0.0.1|::1|127.*|0.*|::|169.254.*|api.anthropic.com|api-staging.anthropic.com|api-pr-preview.anthropic.com|mcp-proxy.anthropic.com|mcp-proxy-staging.anthropic.com|registry.npmjs.org|jsr.io|npm.jsr.io|pypi.org|files.pythonhosted.org|index.crates.io|proxy.golang.org|host.docker.internal|10.*|172.16.*|172.17.*|172.18.*|172.19.*|172.20.*|172.21.*|172.22.*|172.23.*|172.24.*|172.25.*|172.26.*|172.27.*|172.28.*|172.29.*|172.30.*|172.31.*|192.168.*|100.64.0.0/10|*.svc.cluster.local|*.svc.cluster.local -Djdk.http.auth.tunneling.disabledSchemes= -Djdk.http.auth.proxying.disabledSchemes=
Picked up _JAVA_OPTIONS: -XX:+UnlockDiagnosticVMOptions -XX:DisableIntrinsic=_base64_encodeBlock,_base64_decodeBlock

```
