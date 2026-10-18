# Level 1 plan: make the Control Center network boundary fail closed

```yaml
roadmap_item: plan-rick-sec-network
task_id: rt_a8d714c756f4
decision: ENFORCE_LOOPBACK_AT_PROCESS_START
last_verified: 2026-10-18
next_review_due: 2026-11-17
confidence: high for repository behavior; low for the live Windows, Tailscale, and router state
evidence_base: origin/main 4b52c0138ac73ee2f9288ad644eb7d053dc66a22 (no change to control-center/, desktop/, or the perimeter library since 353ff5fb)
```

The decision is to add one fail-closed startup rule. The Control Center process accepts exactly three `HOST` inputs: absent or empty (both mean `127.0.0.1`), `127.0.0.1`, and `::1`. Every other value exits the process before any migration, reconciliation, or `BOOT` write and before `listen`. The real desktop launch path must also go back to passing `127.0.0.1`. Today the desktop path deliberately starts the backend on `0.0.0.0`, so the operating system opens a wildcard listener before the request-level IP check runs. Tailscale access ships **OFF** in this change. It may be turned on later only through a separately approved, tailnet-only path that keeps the backend on loopback and is proven on Michael's Windows PC. The existing password/session and login-lock rules stay as they are. Router exposure cannot be known from this repository and must stay `UNKNOWN`, never PASS, until there is direct router or outside-probe evidence. Confidence: high for this decision, based on the repository sources below. Low for the live host and router, because this worker cannot inspect them.

This is an internal security engineering note, not market research. Profit per sale (rubric A 10) does not apply because nothing is sold, and no third-party price or competitor evidence (rubric A 9) is relevant. The one outside fact the plan touches is Tailscale's behavior, and this worker's web allowlist refused the official Tailscale Serve and firewall pages on 2026-10-18. The plan therefore makes no claim about how Tailscale is configured and prescribes no Tailscale command (confidence on Tailscale: low, not filled from memory). Every factual claim below cites repository evidence or a command run on 2026-10-18. The Windows notes, roadmap, REVIEW queue, status file, progress mirror, and live doctor log were not mounted in this worker (`/mnt/c` does not exist), so none of them is used as evidence.

Every implementation and test described in sections 2 to 5 is **prospective**. This docs-only task delivers no network enforcement and no live Windows or router certification.

## 1. WHAT IS WRONG

### The real production path and failure

1. The desktop app is the real Windows launch path. `buildBackendStartCommand` sets `const host = "0.0.0.0"` at `desktop/rick-control-center/src/node-runtime.js:57` and exports it as `HOST` at line 72. `buildBackendLaunchPlan` calls it at line 104. `buildBackendStartCommand` never reads `env.HOST`, so the wildcard is fixed, not caller-chosen. Confidence: high.
2. The Control Center accepts the value without validation. `control-center/server.js:289` is `const HOST = process.env.HOST || "127.0.0.1";` and `server.listen(PORT, HOST, ...)` at line 3514 uses it. The desktop launch therefore asks the operating system for a wildcard listener, and a later HTTP rejection cannot make that listener localhost-only. Confidence: high.
3. The executable test records the bad behavior as success. `desktop/rick-control-center/test/desktop-security-functional.test.js:118-126` calls the production command builder, and line 122 requires `HOST='0.0.0.0'`. On 2026-10-18, `npm --prefix desktop/rick-control-center test` passed all 119 tests, including that assertion. This is the concrete failing security expectation: the suite is green because it requires the unsafe bind.
4. A second launcher contradicts the desktop path. `scripts/start-control-center.ps1:7, 30, 71-77` says localhost only, refuses a caller `HOST` other than `127.0.0.1`/`localhost`, and then forces `$env:HOST = "127.0.0.1"`. It does not protect a backend started by the desktop command builder. Confidence: high.
5. The request-level rule comes too late to set a network perimeter. `control-center/server.js:1419-1425` calls `phoneAccessAllowed(clientIp(req))` only after a connection has reached Node. `control-center/lib/phone-access.js:17-32` treats every address in `100.64.0.0/10` as Tailscale based only on its numeric range. The focused test `control-center/test/phone-access.test.js:6-16` calls that helper directly. It never opens the real desktop listener and never proves the peer came through Michael's tailnet. It passed on 2026-10-18. Confidence: high about what the code and test do; low about live Tailscale identity, because no live evidence was available.
6. The host-perimeter layer knows port 8788 belongs to Rick (`src/lib/rick-host-perimeter-attestation/types.ts:55-56`), but its public-listener fixtures cover only port 3847 (`fixtures.ts:22-41`). The stage-one smoke checks those fixtures, not the desktop's wildcard 8788 launch. The earlier Inspector packet says a Cursor observation cannot certify Windows, that no active Tailscale enablement was found, and that router/NAT exposure is a separate evidence layer (`rick/reviews/rick-host-perimeter-attestation-stage1/HUMAN_REVIEW_PACKET.md:99-118, 128-135, 169-179`, checked 2026-10-18). Confidence: high.

### How the wildcard got there (history)

Commit `cb03b1feb6f22dea92c500e822763453f8184b19` ("feat: open Command Center on Tailscale with a kill switch", 2026-10-11) made **two** network changes in one commit:

- It added request filtering: `control-center/lib/phone-access.js`, the `phoneAccessAllowed` call at the top of the request handler in `control-center/server.js`, and the helper tests.
- It changed the production desktop listener. In `desktop/rick-control-center/src/node-runtime.js` it replaced `const host = walls.CONTROL_CENTER_HOST;` (which is `"127.0.0.1"`, `desktop/rick-control-center/src/walls.js:22`) with `const host = "0.0.0.0";`.

That commit did **not** touch the `HOST` expression or the `server.listen(PORT, HOST, ...)` statement in `control-center/server.js`. The server already accepted any `HOST` the caller supplied. The wildcard bind came from the desktop caller that the same commit changed. Checked with `git show cb03b1fe -- desktop/rick-control-center/src/node-runtime.js control-center/server.js` on 2026-10-18. Confidence: high.

### What already works and must not be misreported

- Protected routes do require a valid browser session. `requireAuth` redirects to `/login` at `control-center/server.js:326-330`, and the real router calls it before protected routes at line 2229. Some deliberately public boot/login assets and `/api/health` are handled earlier, so "every byte requires login" is not the current rule. Confidence: high.
- Login attempts are limited to eight failures with a 15-minute lock (`control-center/lib/auth.js:19-20` sets `MAX_FAILURES = 8` and `LOCK_MS = 15 * 60 * 1000`; enforcement at lines 316-351). `control-center/test/auth.test.js:36-47` drives nine real HTTP login attempts and sees `LOCKED`; it passed on 2026-10-18. This is login brute-force limiting. The separate `src/lib/rick-cyber/rate-limit.ts` is not imported by the Control Center and must not be cited as Control Center request limiting. Confidence: high.
- The live Windows firewall, Tailscale service, router port-forward table, and external reachability are unknown to this worker. A repository bind setting, a helper PASS, or a cloud-agent socket scan cannot confirm any of them. Confidence: high that the evidence is missing; no claim is made about the live configuration.

### Why the existing rule did not stop it

The existing rule checks the remote address after the operating system has already accepted a connection on a wildcard socket. Its test skips the server and calls the classifier directly. The desktop test separately locks in `0.0.0.0`, and the localhost-only PowerShell launcher is not on that path. No startup check rejects the contradiction, and no real-path test starts the desktop-selected backend and looks at its listener. That is why the words "only available on this PC and on Tailscale" did not stop a wildcard bind.

## 2. THE SMALLEST CHANGE

One rule, one function: **`resolveBindHost(raw)`**, in a new file `control-center/lib/bind-host.js` (new Control Center code belongs under `control-center/lib`, L-018). The desktop caller goes back to the value it had before `cb03b1fe`. No firewall change, router command, tunnel, proxy, Tailscale setup, or new rate limiter is part of this change.

### The HOST contract (one outcome for every input)

`resolveBindHost` receives the **raw** `process.env.HOST`, read after `loadEnvFile()`, with no trimming and no lower-casing:

| Raw `HOST` value | Outcome | Reason |
|---|---|---|
| absent (`undefined`) | bind `127.0.0.1` | Same as today's fallback. Manual starts and `control-center/test/helpers.js` rely on a loopback default, and a missing value can only become loopback. |
| empty string `""` | bind `127.0.0.1` | Must be mapped explicitly before `listen`. Node 22 `server.listen(port, "")` binds the wildcard `::` (run on 2026-10-18: `{"address":"::","family":"IPv6"}`). `control-center/.env` also cannot fill an empty value, because `loadEnvFile` skips keys already present (`control-center/lib/env.js:22`). |
| exactly `127.0.0.1` | bind `127.0.0.1` | Loopback. |
| exactly `::1` | bind `::1` | Loopback. |
| anything else, for example `0.0.0.0`, `::`, `192.168.1.20`, `100.101.102.103`, `localhost`, ` 127.0.0.1`, `127.0.0.1 ` | print one line to stderr naming the refused value, then `process.exit(4)` | A wildcard, LAN, or Tailscale-range literal is not loopback. `localhost` is refused because `listen` resolves it through the host resolver (it bound `::1` here on 2026-10-18), so the result depends on the hosts file and not on this code. Whitespace variants are refused instead of trimmed, so a malformed value can never be silently "fixed". Exit code 4 is distinct from the live-port guard's 3 (`control-center/lib/live-port-guard.js:23`). |

No caller in the repository passes `localhost` today: `helpers.js:132` passes `127.0.0.1`, the desktop path will pass `127.0.0.1`, and the PowerShell launcher forces `127.0.0.1` (`start-control-center.ps1:77`).

### Startup order in `control-center/server.js`

Current lines 280-289 run `assertNotLivePort()` (280), `loadEnvFile()` (281), `runMigrations()` (282), `reconcileStaleRunningChatRequests()` (283), `insertSystemEvent("BOOT", ...)` (284), and only then read `HOST` (289). The new order is:

1. `assertNotLivePort();` (unchanged, line 280; it reads `PORT` and writes nothing).
2. `loadEnvFile();` (unchanged, line 281; it can supply `HOST` from `control-center/.env`, so the host must be resolved after it).
3. `const HOST = resolveBindHost(process.env.HOST);` (**moved** from line 289 to here; it exits with code 4 on refusal).
4. `runMigrations(); reconcileStaleRunningChatRequests(); insertSystemEvent("BOOT", ...);` (unchanged, current lines 282-284).
5. The old line 289 is deleted. `server.listen(PORT, HOST, ...)` at line 3514 is unchanged and now receives only a resolved loopback literal.

Nothing durable is written before step 3. `getDbInternal()` creates the data folder and `app.db` lazily on first call (`control-center/lib/db.js:40-48`), and the first call is `runMigrations()` in step 4. A search for top-level `mkdirSync`/`writeFileSync`/`appendFileSync`/`runMigrations`/`insert` calls in `control-center/lib/*.js` on 2026-10-18 found none. I did not trace every transitive import of `server.js` for import-time side effects; test 1's disk assertion (section 3) is what proves the order on the real process.

### Files for the later Claude Code implementation

| File | Required change |
|---|---|
| `control-center/lib/bind-host.js` | New `resolveBindHost(raw)` implementing the table above exactly. |
| `control-center/server.js` | Import it, call it at step 3 above, delete line 289. No other change. |
| `desktop/rick-control-center/src/node-runtime.js` | Line 57 back to `const host = walls.CONTROL_CENTER_HOST;` (the pre-`cb03b1fe` value, `127.0.0.1`). It still ignores `env.HOST`. |
| `desktop/rick-control-center/test/desktop-security-functional.test.js` | Line 122 expects `HOST='127.0.0.1'` and also asserts no `0.0.0.0` in the arguments. |
| `control-center/test/network-perimeter.test.js` | New real-process tests 1-7 below; temporary state only. |
| `src/lib/rick-host-perimeter-attestation/fixtures.ts` | Add a wildcard-8788 and a loopback-8788 listener sample. |
| `scripts/rick-host-perimeter-attestation-stage1-smoke.ts` | Drive those samples through `inspectListeners` (tests 8-9). No mutation, no live certification. |

The desktop backend becomes localhost-only, so phone access may stop working. That is the intended fail-closed result, not a reason to keep the wildcard bind.

### Invariants that must never break

- No wildcard, LAN, public, Tailscale-literal, resolver-dependent, or malformed bind. Absent and empty `HOST` become `127.0.0.1`; nothing ever falls back to `0.0.0.0` or `::`.
- A refused `HOST` exits before `runMigrations`, `reconcileStaleRunningChatRequests`, the `BOOT` row, and `listen`. A refused start leaves the data folder exactly as it was.
- Local desktop use on `127.0.0.1:8788` keeps working.
- Tailscale access ships OFF until a later task proves a tailnet-only transport on Michael's PC. Ordinary LAN access is never offered in place of Tailscale.
- Protected HTTP routes still require the existing signed owner session; client fields never choose the owner identity.
- Eight wrong passwords still lock that source for 15 minutes. CSRF, session expiry, revocation, and audit behavior do not change.
- No router, firewall, NAT, tunnel, DNS, cloud security-group, credential, publish, spend, send, or gate mutation is added.
- Missing Windows/Tailscale/router evidence is reported as `UNKNOWN` or `EXTERNAL_VERIFICATION_REQUIRED`, never as safe.
- Tests use `os.tmpdir()`, a temporary `CONTROL_CENTER_DATA_DIR`, temporary `RICK_ROOT`/`HERMES_HOME`, and a random high port. They remove what they create and never touch live port 8788, `/tmp/rick-loop-scheduled`, or Michael's files (L-010, L-011).
- The exact-PR/exact-commit approval rules, the audit chain, and all protected loop files stay unchanged.

## 3. THE TESTS TO WRITE

Tests 1-5 and 7 spawn the real entry point `control-center/server.js` with `process.execPath` (the `withTestServer` pattern in `control-center/test/helpers.js:77-145`). Test 6 calls the real desktop `buildBackendLaunchPlan`. None of them may call `resolveBindHost` or `phoneAccessAllowed` as its proof. Every assertion runs unconditionally; none sits inside an `if` (L-039).

Shared method for the server tests:

- **Child environment:** copy `process.env`, then set `PORT` to a random free port, `CONTROL_CENTER_DATA_DIR`, `RICK_ROOT`, and `HERMES_HOME` to fresh folders under one `os.tmpdir()` test folder, and set `HOST` as the test says. For "absent", `delete env.HOST` from the copy so a `HOST` in the parent shell cannot leak in.
- **Disk snapshot:** before spawning, put one sentinel file in each temporary folder and record a sorted recursive list of paths with SHA-256 hashes.
- **Listener check:** read `/proc/net/tcp` and `/proc/net/tcp6` (no PATH lookup needed) and collect the `LISTEN` rows (state `0A`) for the test port. Also try a TCP connect to the port on the first non-internal IPv4 address from `os.networkInterfaces()`. The test asserts such an address exists, because without one the "not reachable from the LAN address" check would prove nothing.
- **`.env` precondition:** before the absent-HOST test, assert `control-center/.env` does not define `HOST`. If it does, the test fails with that message and is not skipped, because `loadEnvFile` would otherwise supply the value. The file did not exist in this checkout on 2026-10-18.

Tests:

1. **Wildcard refused before any durable work.** Spawn the server with `HOST=0.0.0.0`. It must exit with code 4 within 10 seconds, and stderr must name `HOST` and `0.0.0.0`. While it runs, `/proc/net/tcp*` must never show a `LISTEN` row for the port, and a connect to `127.0.0.1:<port>` must be refused. After exit, every temporary folder's path-and-hash list must equal the snapshot exactly, so `app.db`, `app.db-wal`, and `app.db-shm` must not exist and no `BOOT` row can have been written.
2. **Every other non-allowed value refused the same way.** Repeat test 1, one spawn per value, for `::`, `192.168.1.20`, `100.101.102.103`, `localhost`, ` 127.0.0.1` (leading space), and `127.0.0.1 ` (trailing space). Each must exit with code 4, open no listener, and leave the disk snapshot unchanged.
3. **Absent HOST binds loopback only.** Spawn with `HOST` deleted from the child environment (after the `.env` precondition). `GET http://127.0.0.1:<port>/api/health` must return 200. `/proc/net/tcp*` must show exactly one `LISTEN` row for the port, with local address `0100007F` (127.0.0.1) and no `00000000` or all-zero IPv6 row. The connect to the LAN IPv4 address must get `ECONNREFUSED`. On disk, `app.db` must now exist in the temporary data folder (the startup work ran), the sentinels must be unchanged, and `git status --porcelain -- control-center` must be empty. Cleanup stops only this child's PID.
4. **Empty HOST binds loopback only.** Same as test 3 with `HOST=""`. Same listener, LAN-refusal, and disk expectations. This is the case that would become a wildcard `::` if `""` reached `listen` unchanged.
5. **Explicit loopback still works.** Same as test 3 with `HOST=127.0.0.1` (expect the `0100007F` row), and a second spawn with `HOST=::1` (expect exactly one `/proc/net/tcp6` `LISTEN` row whose local address is the IPv6 loopback, and health 200 on `http://[::1]:<port>`). For `::1`, the test first asserts that the machine has IPv6 loopback (`os.networkInterfaces()` lists an internal `::1`) and fails if it does not.
6. **Desktop launch plan passes loopback.** Call the real `buildBackendLaunchPlan("Ubuntu", { serverEnv: { HOST: "0.0.0.0" } })` with temporary `hermesEnvPath`/`localAppData`. The joined arguments must contain `HOST='127.0.0.1'`, must not contain `0.0.0.0`, and must contain no credential value. The temporary folder's path-and-hash list must be unchanged afterwards.
7. **Auth and lock unchanged on a loopback server.** Against a server started as in test 3, an unauthenticated `GET /` must redirect to `/login`. After a correct login, the same page must return 200. On a fresh temporary state, nine bad passwords must end with a 401 whose body contains `LOCKED`, and no `cc_session` cookie may be set. Disk changes are limited to the isolated database files.
8. **Perimeter sees the old desktop exposure.** Feed a listener sample `LISTEN ... 0.0.0.0:8788 ... node` through the existing `inspectListeners` path (not `classifyBindAddress` directly). It must report `UNSAFE_EXPOSURE_DETECTED`, and no file may be created, moved, or edited.
9. **Perimeter does not over-claim on loopback.** Feed `127.0.0.1:8788` through the same path. The listener must be classified as local, and no result may say the Windows firewall, Tailscale, router, or internet perimeter is verified. Disk must not change.
10. **No evidence means unknown.** With no durable router or external-probe evidence, any combined status that Command Center shows must be `UNKNOWN` or `EXTERNAL_VERIFICATION_REQUIRED`, not PASS. No remediation file, firewall rule, or gate may be written.

A real Tailscale peer cannot be faked honestly with an `X-Forwarded-For` header, so that case belongs to the scheduled Windows drill in section 5. If the later implementation cannot get a real tailnet peer and live router evidence, it must report Tailscale and router status as unknown and leave remote access OFF.

## 4. THE BREAK TEST

Each mutation is made in a disposable scratch worktree of the candidate, run, and then thrown away. Each one changes something the named test checks unconditionally.

| # | Mutation (scratch copy only) | Test that must fail | What that test sees |
|---|---|---|---|
| M1 | Make `resolveBindHost` return `raw` for any non-empty value (remove the refusal). | 1 | The process does not exit with code 4. A `00000000:<port>` `LISTEN` row appears, and the disk list gains `app.db`. |
| M2 | Move the `resolveBindHost` call back below `insertSystemEvent("BOOT", ...)` (the old line-289 position). | 1 | The exit code is still 4, but the disk assertion fails because `app.db` and its WAL files now exist. Only the disk half of test 1 catches this. |
| M3 | Change the absent-value branch to return `"0.0.0.0"` without validating it. | 3 | `/proc/net/tcp` shows a `00000000` row instead of exactly `0100007F`, and the LAN-address connect succeeds. |
| M4 | Let `""` pass validation but return the raw `""` to `listen` instead of `"127.0.0.1"`. | 4 | Node binds `::`, so an all-zero `/proc/net/tcp6` row appears instead of the single loopback row. |
| M5 | Remove the empty-string arm so `""` is refused. | 4 | The process exits with code 4 and health never returns 200. |
| M6 | Add `.trim()` to `raw` before comparing. | 2 (` 127.0.0.1` and `127.0.0.1 ` cases) | The process starts and listens instead of exiting with code 4, and the disk list gains `app.db`. |
| M7 | Add `localhost` to the accepted values. | 2 (`localhost` case) | The process starts instead of exiting with code 4. |
| M8 | Change `desktop/rick-control-center/src/node-runtime.js:57` back to `"0.0.0.0"`. | 6 | The arguments contain `HOST='0.0.0.0'`. |
| M9 | Change `MAX_FAILURES` at `control-center/lib/auth.js:19` from 8 to 100. | 7 | The ninth response is not `LOCKED`. |

Keep the failing test name and assertion text from each run, restore the candidate, and rerun everything green.

## 5. HOW TO PROVE IT

Before review, from the candidate commit (absolute `node` path, `RICK_TEST_RUN=1`, no live port):

```bash
node --test control-center/test/network-perimeter.test.js control-center/test/phone-access.test.js control-center/test/auth.test.js
npm --prefix desktop/rick-control-center test
npm run smoke:rick-host-perimeter-attestation-stage1
npm run audit:rick-host-perimeter-attestation-stage1
npm run smoke:cyber-stage1
npm run smoke:cyber-stage2
npm run security:regression
```

Run mutations M1-M9 from section 4 and record each failing test. Also run `git diff --check` and confirm no protected loop file, handoff, package script, dependency, or generated network-remediation file changed.

The scheduled proof uses the landed commit in the scheduled Windows tree, a bare PATH, and no interactive profile (L-044). Start the desktop app through its real launcher, then record:

1. the exact landed commit and the desktop launch command, with secret values left out;
2. WSL `/proc/net/tcp*` rows and Windows listener output showing the Control Center only on loopback port 8788, with no `0.0.0.0:8788`, `[::]:8788`, LAN-address 8788, or public-address 8788 listener;
3. whether the scheduled tree's `control-center/.env` sets `HOST`, and the value if it does. A value outside the contract makes the server refuse to start (exit 4). That counts as a FAIL to fix in `.env`, never a reason to widen the rule;
4. localhost login, the redirect on a protected page, a successful authenticated page, and the eight-failure/15-minute lock;
5. the host-perimeter 8788 wildcard drill returning `UNSAFE_EXPOSURE_DETECTED`, then the loopback case with no false whole-perimeter PASS;
6. real `tailscale status` and Tailscale exposure/configuration evidence if the executable exists. If it is missing, logged out, stale, or unreadable, record `TAILSCALE_ACCESS=OFF_OR_UNKNOWN` and do not bind wider;
7. Windows Firewall evidence for port 8788, and direct router/NAT or outside-probe evidence. If the router cannot be inspected, record `ROUTER_INBOUND=UNKNOWN`; the absence of a repository rule does not prove there is no port forward.

A later, separately approved Tailscale task must show, from a second authenticated tailnet device, that the login page loads, a protected page is refused before login, rate limiting works, and a non-tailnet LAN device cannot connect. Until that proof exists, the scheduled verdict is `LOCALHOST_ONLY=PASS`, `TAILSCALE_ACCESS=OFF`, and `NO_PUBLIC_INBOUND=NOT_FULLY_VERIFIED`. Do not call the level-one network item fully verified from the cloud worker alone.

What ran in this worker on 2026-10-18: the auth/phone suite passed 6 tests and the desktop suite passed 119 tests. Those green results prove the current expectations, including the bad wildcard one. The perimeter smoke could not run: `npx tsx` failed with `Class extends value undefined is not a constructor or null`, and there was no local `node_modules/tsx/dist/cli.mjs`. That is an environment limit, not a product failure. A one-line Node 22.14 check showed `listen(0, "")` binding `::` and `listen(0, "localhost")` binding `::1`; those results support the empty and `localhost` rows of the contract.

## 6. RISKS

- Loopback-only startup can turn off existing phone access. That is safer than keeping an unverified wildcard listener. The user-facing limit must be stated as "Tailscale access OFF".
- A `HOST` value in Michael's real `control-center/.env` (not in git; contents unknown to this worker) that is outside the contract will stop the Control Center from starting after the update. The stderr line must name the refused value and the allowed ones so the fix is obvious. Step 3 of the scheduled proof checks this before anything else is judged.
- Refusing `localhost` breaks anyone who typed it by hand. No repository caller uses it. The alternative, accepting it, makes the bind depend on the hosts file.
- A later proxy may make every backend connection look like it comes from loopback. That proxy must authenticate tailnet membership itself, and the Control Center must still require its owner login for protected routes. Arbitrary forwarded headers must not be trusted.
- Changing only the desktop command would leave a manual `HOST=0.0.0.0` start possible. The server-side refusal is the authoritative rule; the desktop change just aligns its caller.
- Changing only `phoneAccessAllowed` would still leave a public socket open. Request filtering is defense in depth, not the bind boundary.
- A localhost listener does not prove the Windows firewall or router has no forwarding or proxy rule. Direct host and router/outside evidence is still required.
- `100.64.0.0/10` is a numeric range check, not proof of tailnet membership. A matching fixture must not be presented as live verification.
- An import-time write somewhere in `server.js`'s import graph that this note did not trace would run before `resolveBindHost`. Test 1's full disk snapshot catches that on the real process. If it fails for this reason, move only the `resolveBindHost` call earlier (it needs only `loadEnvFile`); do not redesign initialization.
- Tests can damage live state if any path falls back to the normal Control Center database or Hermes home. Each spawned process must point all writable roots at its own `os.tmpdir()` folder, and the disk snapshot covers those folders.
- The `/proc/net` listener check is Linux/WSL only. That matches the scheduled WSL backend. Windows-side listener evidence comes from the scheduled drill, not from this test.
- The host-perimeter smoke currently has no 8788 wildcard fixture. Without tests 8-9, the old desktop exposure could return while the generic 3847 tests stay green.
- The web allowlist blocked the official Tailscale pages on 2026-10-18. A later transport task must read current official documentation and the live account/device state before choosing commands. This plan does not fill that gap from memory.

## Evidence index

| Evidence | What it establishes | Checked |
|---|---|---|
| `desktop/rick-control-center/src/node-runtime.js:54-79, 98-104` at `4b52c013` | The real desktop launch exports a fixed wildcard `HOST=0.0.0.0` and ignores `env.HOST` | 2026-10-18 |
| `desktop/rick-control-center/src/walls.js:22` | `CONTROL_CENTER_HOST` is `127.0.0.1` | 2026-10-18 |
| `desktop/rick-control-center/test/desktop-security-functional.test.js:118-126` | The current test requires the wildcard value | 2026-10-18 |
| `control-center/server.js:280-284, 289, 1419-1425, 3514` | Startup order, the unvalidated `HOST` fallback, the request check after connect, and `listen` on that host | 2026-10-18 |
| `control-center/lib/env.js:7-24`; `control-center/lib/db.js:40-48`; `control-center/lib/live-port-guard.js:20-25` | `.env` fills only absent keys; the database is created lazily; the live-port guard writes nothing and uses exit 3 | 2026-10-18 |
| `control-center/test/helpers.js:77-145` | The real-process spawn pattern; the default test `HOST` is `127.0.0.1` | 2026-10-18 |
| `scripts/start-control-center.ps1:7, 30, 71-77` | The separate manual launcher is loopback-only and does not repair the desktop path | 2026-10-18 |
| `control-center/lib/phone-access.js:17-32`; `control-center/test/phone-access.test.js:6-16` | Numeric-range helper and helper-only coverage | 2026-10-18 |
| `control-center/lib/auth.js:19-20, 316-351`; `control-center/test/auth.test.js:36-47` | The existing real login lock and its HTTP test | 2026-10-18 |
| `src/lib/rick-host-perimeter-attestation/types.ts:55-56`; `fixtures.ts:22-41` | 8788 is known, but wildcard fixtures cover only 3847 | 2026-10-18 |
| `rick/reviews/rick-host-perimeter-attestation-stage1/HUMAN_REVIEW_PACKET.md:99-118, 128-135, 169-179` | Cloud evidence cannot certify Windows, Tailscale, or router/NAT state | 2026-10-18 |
| Commit `cb03b1feb6f22dea92c500e822763453f8184b19` | Added request filtering **and** changed the desktop host from `walls.CONTROL_CENTER_HOST` to `"0.0.0.0"`; left the `server.js` `HOST`/`listen` lines unchanged | 2026-10-18 |
| `node -e` on Node v22.14.0 in this worker | `listen(port, "")` binds `::`; `listen(port, "localhost")` binds `::1`; `process.env.HOST || "127.0.0.1"` maps both absent and `""` to loopback | 2026-10-18 |

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-18 | Cursor worker (`plan-rick-sec-network`, `rt_a8d714c756f4`) | First version: traced the desktop wildcard bind through the real launch plan, separated the existing auth/rate controls from the missing perimeter proof, and specified one fail-closed startup rule, real-process tests, break mutations, and scheduled Windows/router evidence. | The current green desktop test requires `0.0.0.0`; request filtering cannot make that listener private. |
| 2026-10-18 | Cursor worker (Inspector revision, grade C) | Corrected the history: `cb03b1fe` introduced both the request filtering and the desktop `0.0.0.0` host override, and left only the `server.js` `HOST`/`listen` lines unchanged. Replaced the ambiguous "missing host refuses" invariant with one explicit `HOST` contract (absent and empty mean `127.0.0.1`; only `127.0.0.1`/`::1` otherwise; everything else exits 4). Fixed the startup order as `loadEnvFile`, then `resolveBindHost`, then the migrations/reconciliation/`BOOT` writes at `server.js:282-284`. Added absent-, empty-, `::1`-, `localhost`- and whitespace-`HOST` tests with listener and disk expectations, and mapped each validation mutation (M1-M9) to the test that observes it. | Inspector found the old history line wrong and the missing-HOST contract contradicted by the `HOST` fallback expression it pointed to. |
