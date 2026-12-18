# Phase 4 verification

With Docker on PATH and local test credentials configured, run from the root in PowerShell.

```powershell
npm.cmd run docker:test:up
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:integration
npm.cmd run build
npm.cmd run test:browser -- --outage
```

Chrome and free ports 4098 and 5198 are required. Reserve the isolated engine for this run because the outage option stops and restarts mongodb-test. Omit the option for the ordinary journey. Both modes use an isolated database. The monitoring test adapter returns controlled failures and successes. Production worker requests always use the approved HTTPS transport.

The 49 API unit, 13 React and 29 integration tests passed. The worker integration test forced an expired lease, raced claims, reconstructed the engine with pending work, ran 20 concurrent drains, checked a single canonical incident, backdated a fixture to trigger both SLA breaches and confirmed deduplicated notifications. Viewer writes returned 403. The browser outage run verified the worker heartbeat resumed after the database restarted.

Coverage percentages, load saturation and an approved live destination remain unverified.
