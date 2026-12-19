# Testing

Run npm.cmd test for the fast suite. Supertest covers configuration, liveness, readiness transitions, parser failures and safe errors without using MongoDB. The React Testing Library suite exercises branding, loading, successful status, 503 handling, manual refresh and network errors using mocked HTTP responses.

Run npm.cmd run docker:test:up before npm.cmd run test:integration. The integration suite constructs a localhost connection for opsplus_test from dedicated test settings. It uses a randomly named collection, removes it after execution, tests wrong-password authentication, and checks readiness before and after closing the test connection. A missing or misconfigured service fails the suite.

Observed locally on Windows with Node 26.5.0: seven API tests, three React tests and two MongoDB integration tests passed. Local lint, type checking and both builds also passed. See the [execution report](phase-01-report.md) for live-service checks. CI uses a fresh Linux runner and generates disposable credentials and volumes for each run. Hosted workflow execution is pending.

## Phase 2

Run `npm.cmd run test:coverage` with the isolated MongoDB service running. It executes API unit and integration tests together and writes reports under `apps/api/coverage`. Phase 2 integration tests use random logical database names on the dedicated testing service, real MongoDB indexes, test users and synthetic HMAC-signed fixtures.

The final fast suite passed 21 API and 3 React tests. The integration suite passed 28 tests, including all original checks. The coverage run passed 49 API tests and measured 98.39% line and 90.24% branch coverage across Phase 2 backend modules and API helpers. No tests were skipped. Local lint, type checks and both builds passed.

The compiled development API was also exercised over HTTP using bootstrapped accounts and signed GitHub-format requests. A separate test-container outage confirmed readiness and delivery recovery. See the [Phase 2 execution report](phase-02-report.md).

## Phase 3 workspace

Run from the repository root after local setup. Chrome must be installed. The browser runner starts temporary servers on 4098 and 5198 and uses the dedicated test MongoDB on 27019. It replaces the Phase 3 screenshot captures.

```powershell
npm.cmd run docker:test:up
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:integration
npm.cmd run build
npm.cmd run test:browser
```

The local run passed 21 API, 13 React and 28 MongoDB tests. The Chrome workflow also passed. To exercise recovery, run `npm.cmd run test:browser -- --outage` with Docker on PATH when no other test clients are using the engine. This temporarily stops and restarts mongodb-test.

## Phase 4 service monitoring

See [worker and browser verification](phase-04-testing.md). Browser captures now go to docs/screenshots/phase-04.

## Phase 5 hardening

Run npm run test:release after starting the isolated Docker profile. Reserve the test engine for this command. It interrupts mongodb-test and exercises a synthetic restore. See [recovery prerequisites](operations/backup-restore.md).

## Release candidate evidence

The test:release script runs a fresh production UI build with temporary local API fixtures. Use npm run test:release -- --capture only when refreshing the reviewed release screenshots. Ordinary browser runs write to the ignored .npm-cache/browser directory. See the [demo guide](demonstration-guide.md) for prerequisites and test engine interruption.
