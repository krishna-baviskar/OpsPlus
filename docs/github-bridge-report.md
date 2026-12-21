# GitHub integration delivery report

## Scope and rollout

This is a local implementation with fixture-based verification. Read the [architecture, route contracts, lifecycle, migration, security and rollout guide](github-bridge.md) before enabling it. The prior GitHub importer and incident conversion flow remain in place. The new outbound path starts from the incident form or linked incident, stores public changes with the record and uses the separate monitoring worker. A successful incident save can precede GitHub publication. The project settings control publication defaults and synchronization policies.

### File inventory

| Area | Changed | Added |
| --- | --- | --- |
| apps/api/src/modules | github/app.ts, github/issues.ts, github/sync.ts, incidents/model.ts, incidents/repository.ts, incidents/service.ts, phase2.ts, projects.ts | github/bridge.ts, github/link.ts, github/operations.ts |
| apps/api/src | workers/monitoring.worker.ts | migrate-github.ts |
| apps/api/tests | integration/incidents.test.ts | unit/bridge.test.ts |
| apps/web/src | pages/Create.tsx, pages/Detail.tsx, pages/Projects.tsx, services/workspace.ts, tests/operations.test.tsx | pages/GitHubBridge.tsx, services/submission.ts, styles/bridge.css, tests/submission.test.ts |
| apps/web/e2e | workspace.mjs, fixture-github.mjs | bridge.mjs |
| docs | github-integration.md | github-bridge.md, github-bridge-report.md, screenshots/github-bridge/ |

### Verification

The individual passing suites total 189 tests (92 API unit, 49 MongoDB integration and 48 web). The original 170 tests remain. Targeted reruns are excluded from the count. The tests include overlapping claims, lost create responses, lease expiry, comment deletion, duplicate submissions, migration replay, independent verification and lifecycle changes. The same-tab recovery test checks the submission helper, without simulating a real network interruption.

The project browser journey exposed a 409 during resolution. Sync-only writes had incremented the incident version while the resolution form was open. After restricting version changes to incident changes the original journey passed. General and team browser journeys passed. The Node 26 ESM handler smoke test passed with the isolated MongoDB fixture after correcting the test port. The publication journey used a local GitHub substitute and checked the linked record and exclusion of private investigation details.

Actual component captures from that journey are available at [390](screenshots/github-bridge/preview-390.png), [768](screenshots/github-bridge/preview-768.png), [1024](screenshots/github-bridge/preview-1024.png), [1440](screenshots/github-bridge/preview-1440.png), [1680](screenshots/github-bridge/preview-1680.png) and [linked issue](screenshots/github-bridge/linked.png).

Existing production returned HTTP 200 for health and readiness in a single sample (1.93 s and 9.59 s respectively). These measurements do not validate this local implementation. No independent live GitHub round trip, production sign-in, permission change, migration or deployment was performed.

## Failure recovery checklist

This table defines expected handling and operator checks. It is not a claim that every failure was injected. Evidence is what to inspect, when available. Worker history and notifications are separate writes and may be missing after interruption. For retries, check the operation ID before resubmitting. Never repeat an ambiguous create blindly.

| Failure | Expected persisted state and feedback | Retry or recovery | Evidence |
| --- | --- | --- | --- |
| 1 GitHub outage | Pending work, retry status | Bounded backoff, reconcile sent creates | Operation attempts |
| 2 Database outage | Existing records retained, API unavailable or outcome unknown | Restore connectivity and check submission before retry | Readiness logs, lease |
| 3 Expired installation token | Unfinished operation, auth error | Invalidate and obtain a fresh scoped token, check grant if repeated | Attempt status |
| 4 Missing permission | Publication blocked, access warning | Approve installation scope and reload options | Access check |
| 5 Disconnected repo | Retain local incident, stop writes | Reconnect same ID after approval | Connection status |
| 6 Deleted repo | Preserve link, inaccessible warning | Confirm deletion, never target a namesake | Repository ID |
| 7 Rename | Same identity, refresh displayed name | Refresh metadata and resync | Repository event |
| 8 Transfer | Access uncertain, retain link | Recheck installation and ownership before resuming | Grant and ID |
| 9 Archived repo | Write unavailable | Resume after approved unarchive and metadata refresh | Repository status |
| 10 Revocation | Access blocked | Reauthorize, verify scope | Installation event |
| 11 Rate limit | Retry scheduled | Respect server wait and retry budget | Retry time |
| 12 Timeout | Unconfirmed operation | Retry reads, reconcile writes | Attempt ID |
| 13 Lost issue response | Send intent retained, potentially ambiguous | Check bot and marker, review unresolved matches | Issue ID and marker |
| 14 Duplicate delivery | One logical mapping | Ignore replay, reconcile latest state | Delivery ID |
| 15 Duplicate submit | Existing incident returned for same scoped key | Reuse key | Submission index |
| 16 Worker crash | Pending or leased work | Restart worker and reconcile sent work | Heartbeat and lease |
| 17 Lease expiry | Reclaimable job | Claim again with fresh lease | Claim ID |
| 18 DB failure after send | Remote change possible | Restore DB and check markers before sending | Intent and remote record |
| 19 Concurrent issue edits | Conflict on divergent shared edits | Review remote and merge, final GitHub write race remains | Base and remote snapshots |
| 20 Concurrent comment edits | Preserve latest known version, review conflicts | Fetch again before editing | Comment ID and timestamps |
| 21 External close | GitHub closed, local verification still required | Follow normal incident lifecycle | Status history |
| 22 External reopen | Refresh linked state, keep local controls | Review incident separately | Issue history |
| 23 Archived project | Pending work blocked | Restore project and review queue | Project and job |
| 24 Removed actor | Deny unauthorized work | Authorized operator reviews pending action | Membership and operation |
| 25 Disabled organisation | Block work under archived scope | Restore authorized scope before resuming | Organisation state |
| 26 Refresh during create | Pending UUID recoverable for identical input in same tab | Re-enter identical fields or inspect incidents first | Submission key |
| 27 Refresh during sync | Operation survives browser | Reopen incident and check progress | Incident and worker |
| 28 Cold start | Health independent, readiness gated | Await initialization and retry safe reads | Initialization log |
| 29 Function timeout | Unknown outcome | Check for persisted submission | Request and incident |
| 30 Interrupted webhook | Projection may be incomplete | Check delivery, redeliver and reconcile, check comments separately | Delivery and projection |
| 31 Partial import | Partial catalogue | Resync with identity deduplication | Import history |
| 32 Invalid label | Validation failure or missing remote label | Refresh options, inspect actual labels and correct draft | Response and issue |
| 33 Invalid assignee | Rejected or omitted assignment | Refresh eligible users and verify remote result | Remote assignees |
| 34 Missing milestone | Rejected or missing milestone | Refresh and select valid milestone | Remote milestone |
| 35 Unauthorized issue transfer | Treat identity change as unsafe | Stop writes, check destination grant and issue ID manually | Repository and issue IDs |

Remaining verification includes real installation lifecycle changes, repository transfers, interruptions between separate writes, delayed or silently dropped metadata and live rate limiting. Same-tab recovery depends on session storage and identical serialized input. Clearing storage, switching tabs or changing fields can generate a different request. Inspect the incident list after an uncertain save. See the [known boundaries and rollback procedure](github-bridge.md) before rollout.

TypeScript checks, lint and production builds passed. The final web changes also passed a fresh web build and release-mode browser publication journey.
