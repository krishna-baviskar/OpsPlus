# CodeZero review 1 follow-up

## Findings and corrections

| Finding | Before | After |
| --- | --- | --- |
| Pending recovery activity | A healthy or repeat-down sample was written to history, then the worker attempted an incident update and cleared pending without checking the write result. A duplicate event, terminal incident or exhausted audit budget could all match zero documents. | The incident repository fences automated appends by incident version and status. It distinguishes applied, already recorded, skipped by policy and retryable conflict. A retryable conflict leaves the same pending ID in place for a subsequent drain. |
| Monitoring boundaries | HTTP handlers knew the lease and pending fields. The API and worker each initialized the incident counter. | The engine owns schedule changes, settings writes and history retrieval. Both processes use the same storage initializer. Route validation, envelopes, scheduling filters and cooldown remain in effect. |
| Action eligibility | The frontend hid both review actions from the resolver, while the API allowed a resolving administrator to return the incident to investigation with a reason. | The detail response includes actor-specific allowed actions. The frontend renders those actions, and the transition endpoint uses the same role and ownership predicate. The server still enforces independent verification, expected version, reasons and evidence. |
| Shared contracts | Creation enums and length limits were duplicated. Priority calculation was already shared. | A browser-safe contract shares the creation values and keeps the existing priority calculation. The form retains its own empty-field handling. |
| Ajv removal | No direct application import was found. The resolver declares an optional peer and the previous release had an invalid tree with ESLint's Ajv 6. | Ajv stays in the web development workspace. No dependency or lockfile changes were made. |

## Pending-sample policy

The existing guards test zero-based array positions 179, 189 and 199. They permit up to 179 monitoring entries, 189 SLA entries and 199 human entries in the shared history before the respective write is blocked. The different guards preserve space for SLA and human events. Their numeric values were retained.

A confirmed duplicate acknowledges the sample without adding another event. A closed, cancelled or missing incident, or an incident at the monitoring audit limit, is an intentional skip. The check remains in monitoring history. An unmatched update against a still-eligible incident is retried. Acknowledgement filters by the original pending ID so an older worker cannot clear a newer sample. SLA events are reconsidered in later reconciliation sweeps and retain their existing event IDs.

## Changed source and tests

- Incident API and contract under `apps/api/src/modules/incidents/`.
- Monitoring engine, routes and startup wiring under `apps/api/src/modules/` and `apps/api/src/workers/`.
- Incident creation and detail, workspace response types, TypeScript options and React tests under `apps/web/`.
- MongoDB regression cases in `apps/api/tests/integration/incidents.test.ts` and `monitoring.test.ts`.

## Verification

The monitoring regression used a real MongoDB update targeting a nonexistent document to force zero matches. The original implementation failed at the assertion that pending should remain defined. The corrected test verifies retry and restart, one successful recovery entry, duplicate acknowledgement, capacity exhaustion and a close between reading and writing. The incident and React tests cover server-provided return to investigation and blocked self-verification.

With isolated MongoDB already running, execute:

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:integration
npm.cmd run build
```

All 101 tests passed (57 API unit, 14 React and 30 MongoDB integration). Lint, type checking and both builds passed. The existing Chrome journey passed through manual and GitHub incident handling, stale draft recovery, monitoring and independent closure.

The retry coverage simulates a worker restart by draining the persisted sample through another engine instance. Production traffic, live service integrations and coverage percentages were outside this verification. The changes remain local.
