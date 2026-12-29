# TLA+ Check Report — phase-gates

- Status: **passed**
- Last run: 2026-12-29T10:05:16.278Z
- Summary: no error found (33909388 states generated, 2084040 distinct)
- Exit code: 0
- Duration: 157.6s

## stdout
```
TLC2 Version 2.19 of 08 August 2024 (rev: 5a47802)
Running breadth-first search Model-Checking with fp 7 and seed -2288874690556165369 with 1 worker on 4 cores with 3040MB heap and 64MB offheap memory [pid: 7354] (Linux 6.18.44-fc-v5796 amd64, Ubuntu 21.0.13.1 x86_64, MSBDiskFPSet, DiskStateQueue).
Parsing file ./.formal/specs/phase-gates/tla/model.tla
Parsing file $TMPDIR/rd-flow-tlc-VTMJIM/Naturals.tla
Semantic processing of module Naturals
Semantic processing of module model
Starting... (2026-12-29 10:02:39)
Computing initial states...
Computed 2 initial states...
Finished computing initial states: 4 distinct states generated at 2026-12-29 10:02:39.
Progress(9) at 2026-12-29 10:02:42: 477,457 states generated (477,457 s/min), 81,499 distinct states found (81,499 ds/min), 47,504 states left on queue.
Progress(14) at 2026-12-29 10:03:42: 13,557,553 states generated (13,080,096 s/min), 1,229,479 distinct states found (1,147,980 ds/min), 350,165 states left on queue.
Progress(16) at 2026-12-29 10:04:42: 26,762,595 states generated (13,205,042 s/min), 1,862,110 distinct states found (632,631 ds/min), 190,042 states left on queue.
Model checking completed. No error has been found.
  Estimates of the probability that TLC did not check all reachable states
  because two distinct states had the same fingerprint:
  calculated (optimistic):  val = 3.6E-6
  based on the actual fingerprints:  val = 2.6E-7
33909388 states generated, 2084040 distinct states found, 0 states left on queue.
The depth of the complete state graph search is 20.
The average outdegree of the complete state graph is 1 (minimum is 0, the maximum 14 and the 95th percentile is 5).
Finished in 02min 36s at (2026-12-29 10:05:15)

```

## stderr
```
Picked up JAVA_TOOL_OPTIONS: -Djavax.net.ssl.trustStore=/etc/ssl/certs/java/cacerts -Djavax.net.ssl.trustStoreType=JKS -Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort=39429 -Dhttp.nonProxyHosts=localhost|127.0.0.1|::1|127.*|0.*|::|169.254.*|api.anthropic.com|api-staging.anthropic.com|api-pr-preview.anthropic.com|mcp-proxy.anthropic.com|mcp-proxy-staging.anthropic.com|registry.npmjs.org|jsr.io|npm.jsr.io|pypi.org|files.pythonhosted.org|index.crates.io|proxy.golang.org|host.docker.internal|10.*|172.16.*|172.17.*|172.18.*|172.19.*|172.20.*|172.21.*|172.22.*|172.23.*|172.24.*|172.25.*|172.26.*|172.27.*|172.28.*|172.29.*|172.30.*|172.31.*|192.168.*|100.64.0.0/10|*.svc.cluster.local|*.svc.cluster.local -Djdk.http.auth.tunneling.disabledSchemes= -Djdk.http.auth.proxying.disabledSchemes=
Picked up _JAVA_OPTIONS: -XX:+UnlockDiagnosticVMOptions -XX:DisableIntrinsic=_base64_encodeBlock,_base64_decodeBlock

```
