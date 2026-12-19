# OpsPlus

**Detect. Automate. Resolve. Verify.**

Teams often track bugs in GitHub Issues and then coordinate investigation and fix verification manually. OpsPlus brings manual incident reports and authorised GitHub issues into the same workflow and preserves the evidence used to close each incident.

Phase 3 adds a React operations workspace with authenticated dashboards, My work, a searchable incident explorer, manual reporting, assignments, private notes, resolution, independent review and closure. GitHub imports and manual reports use the same lifecycle. Infrastructure status is available before sign-in.

![Dashboard from an isolated browser run](docs/screenshots/phase-03/dashboard.png)

See [sign-in](docs/screenshots/phase-03/login.png), [investigation](docs/screenshots/phase-03/investigation.png), [verification](docs/screenshots/phase-03/verification.png) and [mobile](docs/screenshots/phase-03/mobile.png).

Follow the [operator guide](docs/ui-workflows.md) to investigate, resolve and verify an incident. Reloading requires reauthentication because the 15-minute token lives in memory. See the [Phase 3 report](docs/phase-03-report.md) for test results and limitations.

## Quick start

Phase 3 passed 21 API tests, 13 React tests, 28 MongoDB integration tests and the Chrome workflow. See [testing](docs/testing.md) for reproduction steps.

Use a supported Node.js 26 LTS release, npm, Git and Docker Desktop in Linux-container mode. From the workspace root in PowerShell:

```powershell
npm.cmd ci
npm.cmd run env:init
npm.cmd run docker:up
npm.cmd run dev
```

Open http://localhost:5173. Express binds to http://127.0.0.1:4000. MongoDB development and test services use host loopback ports 27018 and 27019. The test service uses a dedicated Compose profile, credentials and volume. The environment script creates ignored local credentials and preserves existing files.

Use the [development account bootstrap](docs/setup.md#development-accounts) before calling authenticated endpoints. Log in at `POST /api/auth/login` and send the returned bearer token when calling `POST /api/incidents`. To enable automated incident creation, configure the backend secret, repository IDs and Issues webhook as described in the [GitHub integration guide](docs/github-integration.md).

MongoDB stores users, incidents, and the incident number counter. Each incident tracks its source, assignments, verification evidence, version and activity. The API only closes verified incidents. See the [API reference](docs/api-reference.md) and [lifecycle rules](docs/incident-lifecycle.md).

| Endpoint        | Result                                                      |
| --------------- | ----------------------------------------------------------- |
| GET /api/health | HTTP 200 when Express is running                            |
| GET /api/ready  | HTTP 200 with a successful MongoDB ping, HTTP 503 otherwise |

React, Vite, Tailwind CSS, React Router and TanStack Query power the web workspace. Express, Mongoose, Zod and Pino power the API. npm workspaces share a lockfile and strict TypeScript tooling. GitHub Actions defines build and test checks.

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run docker:test:up
npm.cmd run test:integration
npm.cmd run test:coverage
npm.cmd run test:browser
npm.cmd run docker:down
```

Phase 2 is single-tenant with a process-local login limiter and a bounded embedded audit timeline. GitHub delivery is synchronous. The local signed webhook demonstration and remaining assessment work are documented in the [Phase 2 execution report](docs/phase-02-report.md).

See [Windows setup](docs/setup.md), [architecture](docs/architecture.md), [database operations](docs/database.md), [development](docs/development.md), [testing](docs/testing.md), [security](docs/security.md) and [CodeZero review prompts](docs/code0-experience.md).

## Phase 4 service monitoring

Use [Monitoring](http://localhost:5173/reliability/services) to register approved HTTPS services and inspect outage history. Configure [approved destinations](docs/monitoring-security.md) in apps/api/.env before starting the API and run `npm run dev:worker` alongside the development servers. See the [Phase 4 report](docs/phase-04-report.md).

## Phase 5 hardening

See the [release decision](docs/phase-05-report.md), [local measurements](docs/performance/backend-benchmark.md) and [operations runbook](docs/operations/incident-runbook.md).
