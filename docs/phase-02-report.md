# OpsPlus Phase 2 execution report

## A. Baseline preservation

Phase 1 commit `99ee133` was preserved. The preflight started from a clean working tree and passed the original seven API, three React and two MongoDB tests. The React workspace, Docker Compose configuration, credentials and named volumes were preserved. Chrome rendered live readiness at a 390-pixel viewport with a single-column layout and no horizontal overflow. See the [baseline record](phase-02-baseline.md).

## B. Implemented features

The API implements salted password login, 15-minute JWTs, four backend roles, development account bootstrap, manual reporting, signed GitHub ingestion, priority calculation, assignment, internal work notes, lifecycle transitions, independent verification, activity history, pagination, filtering, search and database-backed statistics.

## C. Files changed

```text
apps/api/
  src/
    app.ts, server.ts, seed-admin.ts
    config/env.ts, database/mongoose.ts, middleware/api.ts
    modules/
      auth/{auth,password,user}.ts
      github/routes.ts
      incidents/{inputs,model,policy,repository,routes,service}.ts
      phase2.ts
  tests/{fixtures,integration,unit}/
  vitest.config.ts, tsconfig.json, .env.example, package.json
docs/
  phase-02-baseline.md, phase-02-report.md, api-reference.md
  incident-lifecycle.md, github-integration.md
  architecture.md, database.md, security.md, setup.md, testing.md, code0-experience.md
scripts/init-env.mjs
README.md, package.json, package-lock.json
```

## D. Database

The `users`, `incidents` and `incidentcounters` collections use the existing standalone MongoDB service. The atomic counter generated distinct incident numbers during eight concurrent manual submissions. The incident number has a unique index. The partial compound index enforces GitHub issue identity on numeric repository and issue IDs. A direct duplicate database insert was rejected. An incident mutation updates state, audit entry and version atomically. One of eight concurrent requests with the same version succeeded, and seven received 409.

## E. API endpoints

The [API reference](api-reference.md) lists all routes and verified contracts, including preserved health and readiness, login and current user, incident list/create/details/activity/statistics, assignment, notes, transitions, verification and signed webhook ingestion.

## F. GitHub automation

Authenticated raw-body requests ingested eligible `opened` and `labeled` issues. The tests rejected invalid signatures, disallowed repository IDs, oversize bodies and malformed inputs and ignored non-bug issues, pull requests and irrelevant actions. Twelve concurrent deliveries produced one 201 and eleven 200 responses referencing the same incident. A real local HTTP demo produced one incident and one creation event across a signed request and replay.

Stopping only the isolated MongoDB test container left liveness at 200, returned readiness 503 and produced a retryable webhook 503. After restarting MongoDB, the same API process returned readiness 200. Retrying the same delivery produced 201 and replay returned the same incident at 200. Those two successful local operations took 60 ms in that run. Public GitHub delivery remains unverified because no webhook or HTTPS endpoint was configured.

## G. Incident lifecycle

NEW, IN_PROGRESS, ON_HOLD, RESOLVED, VERIFIED, CLOSED and CANCELED follow the [transition table](incident-lifecycle.md). In the compiled development API the bootstrap preserved an existing administrator on repeat, a manual incident was retrieved after creation, incomplete evidence was rejected, a different reviewer verified it, and the reviewer closed it. Five expected activity events were present. Failed verification was separately tested and preserved in the timeline. Generated demo accounts and matching demo incidents were removed after verification.

## H. Security

Verification covered signature tampering, inactive and revoked accounts, expired and invalid JWTs, role denial, missing verification evidence, self-review denial, invalid references and attempts to override server-owned fields. Local signing secrets and MongoDB credentials remain in ignored environment files.

## I. Test results

| Command                      | Passed                                        | Failed | Skipped |
| ---------------------------- | --------------------------------------------- | ------ | ------- |
| npm.cmd run lint             | Passed                                        | 0      | 0       |
| npm.cmd run typecheck        | Passed                                        | 0      | 0       |
| npm.cmd test                 | 21 API and 3 React tests                      | 0      | 0       |
| npm.cmd run test:integration | 28 tests                                      | 0      | 0       |
| npm.cmd run build            | API and web builds passed                     | 0      | 0       |
| npm.cmd run test:coverage    | 49 API tests, including the integration suite | 0      | 0       |

V8 measured 98.39% line, 97.51% statement, 90.24% branch and 100% function coverage in Phase 2 backend modules and API helpers. The offline npm ci dry run and Compose configuration validation passed.

## J. CodeZero evidence

Frigga Code0 2.3.5 was found on disk, but this session had no programmatic access to the extension chat. The database/concurrency and webhook security prompts are ready in the [CodeZero record](code0-experience.md). Genuine findings and screenshots are pending.

## K. Known limitations

The login limiter is process-local and the audit timeline is capped at 200 entries per incident. GitHub ingestion is synchronous and supports operator redelivery. Repository enablement is environment-managed, and incident read access is single-tenant. Public GitHub delivery, hosted GitHub Actions and genuine CodeZero review remain pending.

## L. Phase 3 readiness

Phase 3 can use authentication and role data, paginated list and detail APIs, assignment, notes, versioned lifecycle actions, verification and statistics. The Phase 1 status page continues to run at http://localhost:5173. The incident UI remains Phase 3 work.
