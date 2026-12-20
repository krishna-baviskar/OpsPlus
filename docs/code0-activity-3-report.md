# Activity 3 testing and reliability report

The [supplied Activity 3 prompt](code0-activity-3-prompt.md) set the scope. Codex performed the local test work. Original Code0 Chat output or a screenshot for this activity remains pending.

## Existing coverage and gaps

The 113-test baseline included expired and revoked bearer tokens, viewer and assignment permissions, independent verification, optimistic transition races, GitHub replay, stale leases, pending recovery, outage thresholds, SLA escalation and database disconnect behavior. Frontend tests already covered rejected sign-in, session expiration handling, rejected creation drafts and loading states. The existing Chrome release workflow covers stale draft reconciliation and an isolated database restart. The following assertions extend that baseline.

| Scenario and implementation | Previous gap and operational impact | Expected behavior and regression |
| --- | --- | --- |
| Concurrent assignment in incident `assign()` and repository `update()` | Transition races were tested separately. Conflicting assignments could cause unclear ownership if the audit record diverged. | Two admin requests at version zero yield one success and one conflict. The stored assignment and sole assignment audit entry match the winner. |
| Human note during monitoring `drain()` | A zero-match write was tested. A genuine human note interleaving was missing from that scenario. | The stale append leaves recovery pending. The retry persists both the human note and recovery once, in order, with two version increments. |
| Manual scheduling in `changeSchedule()` | Stale leases and worker claims were covered. An immediate repeat request could otherwise queue avoidable work. | The first request schedules and the immediate repeat matches no document. |
| Exact UTC SLA boundary in `sla()` | Existing checks used relative times and skipped the exact deadline. An off-by-one breach would affect reporting. | At the deadline the unfinished target is at risk. One millisecond later it is breached. A human response exactly on time meets the target. |
| Reopened incident SLA in `sla()` | Tests did not distinguish the first human resolution from a recovery sample after reopening. | Reopening preserves the first human resolution for SLA purposes. A service-recovery timestamp alone leaves the resolution clock running. |
| Recipient isolation and replay in notification routes and `reconcile()` | Deduplication counts were covered. Read state could otherwise cross recipients or reset after replay. | A different recipient cannot mark the target read. Concurrent legitimate reads remain idempotent, and reconciliation preserves read status and count. |
| Incident detail retry in `Detail()` | Existing status and dashboard error tests did not exercise recovering a detail view. | A mocked 503 hides actions. Retrying after recovery renders the server-provided action and dismisses the error. |

## Changes and results

Extended `apps/api/tests/unit/monitoring.test.ts`, `apps/api/tests/integration/incidents.test.ts`, `apps/api/tests/integration/monitoring.test.ts` and `apps/web/src/tests/operations.test.tsx`. Added four named tests and expanded the existing worker scenario. The new assertions exposed no production defect. No runtime implementation changes were needed.

| API coverage metric | Measured baseline | After |
| --- | ---: | ---: |
| Statements | 83.39% | 84.98% |
| Branches | 78.17% | 79.28% |
| Functions | 75.00% | 79.16% |
| Lines | 84.96% | 86.09% |

The V8 report measures the scope configured by the existing API coverage command. It does not measure React or all worker runtime paths. Final results were 71 API unit, 15 React, and 31 MongoDB integration tests, for **117 passed, zero failed and zero skipped**. The separate coverage rerun passed 102 API tests. Lint, type checking and both production builds passed.

## Reproduce locally

With isolated test MongoDB running, execute:

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:integration
npm.cmd run test:coverage
npm.cmd run build
```

Monitoring uses injected responses and a controlled interleaving against disposable MongoDB fixtures. The run did not exercise live probes, real process termination, retry backoff timing, or another Chrome outage rehearsal. Rapid duplicate browser submissions and cross-browser behavior remain outside these added cases. Earlier Code0 changes remain in the working tree alongside the tests and documentation.
