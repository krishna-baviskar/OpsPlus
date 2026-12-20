# OpsPlus

For registration, email setup, invitations and organisation access, see the [collaboration guide and verification report](docs/collaboration.md). For hosting, see [Vercel services](docs/vercel.md).

**Detect. Automate. Resolve. Verify.**

When checkout returns a success code but the customer never receives a receipt, who owns the investigation? What proves the fix worked? OpsPlus brings the original report, service history, engineering notes and independent verification into one incident record.

[Watch the 3:50 demo](docs/opsplus-demo.mp4) · [Run the viewer sandbox](docs/demonstration-guide.md) · [Release status](docs/phase-06-report.md)

![OpsPlus dashboard with synthetic incidents](docs/screenshots/phase-06/dashboard.png)

## Connect a project

Sign in as an administrator and open **Projects > New Project**. Enter a name and paste one GitHub repository URL per line in step 2. Choose **Connect GitHub** or **Use existing installation**, select repositories, review synchronization rules and add teammates. You can also leave the URL list empty and connect later in project settings. Use the sidebar to switch workspaces or select **All Projects**.

Follow the [GitHub App setup, project permissions, migration and test guide](docs/projects.md) before connecting real repositories. Run the API and worker together. Existing allowlisted webhooks remain available in the default workspace.

![Projects with synthetic workspace data](docs/screenshots/projects/projects.png)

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

Install Git, Node.js 26 with npm, and Docker Desktop using Linux containers. Local release verification used Node.js 26.5.0. Run these commands from the repository root in PowerShell.

```powershell
npm.cmd ci
npm.cmd run env:init
npm.cmd run docker:up
npm.cmd run dev
```

The environment initializer preserves existing configuration. Follow [account bootstrap](docs/setup.md#development-accounts) for a development administrator and reviewer. Open [the workspace](http://localhost:5173/login). Express uses 127.0.0.1:4000 and MongoDB uses 127.0.0.1:27018. Sessions use in-memory 15-minute JWTs. Reloading requires sign-in.

For monitoring, set MONITOR_URLS in apps/api/.env to the approved HTTPS endpoints, restart the API and run `npm.cmd run dev:worker` in a separate terminal. For legacy single-workspace ingestion configure GITHUB_REPOSITORY_IDS and GITHUB_WEBHOOK_SECRET and subscribe to Issues at /api/webhooks/github. Follow the [GitHub setup](docs/github-integration.md) and [monitoring policy](docs/monitoring-security.md). Server-side permissions, authenticated writes and independent review apply to every source. See [security controls](docs/security/api-security.md).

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

The newer local candidate passed **122 tests on rerun** (72 API unit, 18 React, 32 MongoDB integration). The first integration run timed out in the login rate-limit test. All 32 integration tests passed on the separate rerun. API line coverage was **86.84%**. Lint, type checking and both production builds passed. See the [release verification record](docs/release-verification.md) and [earlier measurements](docs/phase-06-report.md).

## Candidate status

Version 1.0.0-rc.1 is prepared for local evaluation. Published `main` is at `2f05bd8`, with [passing hosted CI](https://github.com/krishna-baviskar/OpsPlus/actions/runs/50478352386) for that revision only. The newer local candidate awaits publication approval and its own hosted run. Live integration evidence, independent review and [CodeZero activities](docs/code0-experience.md) remain pending. The system assumes a single organization and bounded history. Further work includes production identity provisioning, sustained-load measurement and live endpoint validation. See [release blockers](docs/release-blockers.md), [deployment proposal](docs/operations/release-deployment.md), [assessment mapping](docs/assessment-mapping.md) and [engineering questions](docs/interview-guide.md).
