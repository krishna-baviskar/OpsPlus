# OpsPlus

**Detect. Automate. Resolve. Verify.**

When checkout returns a success code but the customer never receives a receipt, who owns the investigation? What proves the fix worked? OpsPlus brings the original report, service history, engineering notes and independent verification into one incident record.

[Watch the 3:50 demo](docs/opsplus-demo.mp4) · [Run the viewer sandbox](docs/demonstration-guide.md) · [Release status](docs/phase-06-report.md)

![OpsPlus dashboard with synthetic incidents](docs/screenshots/phase-06/dashboard.png)

## From report to closure

Engineers can open a report manually. A signed GitHub issue labeled `bug` or a confirmed service outage can also create one. The workspace shows priorities, assignments, SLA deadlines, notifications and the activity timeline. Version checks preserve concurrent edits.

An engineer moves an incident from new to investigation, optionally places it on hold, then records a resolution. A separate reviewer supplies test evidence. A failed review returns the incident to investigation. A verified incident can be closed. A recovered endpoint alone leaves the human review outstanding.

[Report](docs/screenshots/phase-06/creation.png) · [Investigation](docs/screenshots/phase-06/investigation.png) · [Service history](docs/screenshots/phase-06/monitoring.png) · [Review](docs/screenshots/phase-06/review.png) · [Mobile](docs/screenshots/phase-06/mobile.png)

## Architecture

```mermaid
flowchart LR
  React --> Express
  GitHub -->|Signed issue| Express
  Express --> Incidents --> MongoDB
  Express --> MongoDB
  Worker -->|HTTPS| Services
  Worker -->|Leases, incidents, SLA events and notifications| MongoDB
```

- `apps/web` contains the Vite, React, React Router, TanStack Query and Tailwind workspace.
- `apps/api` contains the Express API, Mongoose models, Zod validation, Pino logging and separate Node worker.
- `scripts` holds environment and demo bootstrapping. `compose.yaml` defines separate local MongoDB engines and volumes.
- `docs` contains [system diagrams](docs/release-diagrams.md), [API contracts](docs/api-reference.md), [data storage](docs/database.md) and [operating guides](docs/operations/incident-runbook.md).

## Run locally

Install Git, Node 26 with npm and Docker Desktop using Linux containers. Run these commands from the repository root in PowerShell.

```powershell
npm.cmd ci
npm.cmd run env:init
npm.cmd run docker:up
npm.cmd run dev
```

The environment initializer preserves existing configuration. Follow [account bootstrap](docs/setup.md#development-accounts) for a development administrator and reviewer. Open [the workspace](http://localhost:5173/login). Express uses 127.0.0.1:4000 and MongoDB uses 127.0.0.1:27018. Sessions use in-memory 15-minute JWTs. Reloading requires sign-in.

For monitoring, set MONITOR_URLS in apps/api/.env to the approved HTTPS endpoints, restart the API and run `npm.cmd run dev:worker` in a separate terminal. For issue ingestion configure GITHUB_REPOSITORY_IDS and GITHUB_WEBHOOK_SECRET and subscribe to Issues at /api/webhooks/github. Follow the [GitHub setup](docs/github-integration.md) and [monitoring policy](docs/monitoring-security.md). Server-side permissions, authenticated writes and independent review apply to every source. See [security controls](docs/security/api-security.md).

## Verify the release

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run docker:test:up
npm.cmd run test:integration
npm.cmd run test:coverage
npm.cmd run test:release
```

The release drill needs Google Chrome, Docker on PATH and free ports 4098 and 5198. It temporarily restarts the isolated test engine on port 27019. It demonstrates local signed webhook ingestion, simulated check failures, human closure, recurrence and a synthetic [backup and restore](docs/operations/backup-restore.md).

All 99 local tests passed. In the four-client release run, all 40 creates persisted and 12 competing transitions produced one accepted update and 11 expected conflicts. The filtered list p95 was 58.33 ms. See [local measurements and limits](docs/phase-06-report.md).

## Candidate status

Version 1.0.0-rc.1 is prepared for local evaluation. [Hosted candidate CI](https://github.com/krishna-baviskar/OpsPlus/actions/runs/50477827041) passed. Live integration evidence, independent review and [CodeZero activities](docs/code0-experience.md) remain pending. The system assumes a single organization and bounded history. Further work includes production identity provisioning, sustained-load measurement and live endpoint validation. See [release blockers](docs/release-blockers.md), [deployment proposal](docs/operations/release-deployment.md), [assessment mapping](docs/assessment-mapping.md) and [engineering questions](docs/interview-guide.md).
