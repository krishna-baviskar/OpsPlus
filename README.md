# OpsPlus

**Detect. Track. Verify.**

Teams often track bugs in GitHub Issues and then have to coordinate investigation and fix verification manually. OpsPlus is intended to ingest authorized GitHub bug reports, track each incident through resolution, and preserve verification evidence.

Phase 1 provides the application foundation. The status page displays live Express and MongoDB checks. GitHub integration, authentication, incidents, notifications and analytics are planned for later phases.

## Quick start

Use a supported Node.js 26 LTS release, npm, Git and Docker Desktop in Linux-container mode. From the workspace root in PowerShell:

```powershell
npm.cmd ci
npm.cmd run env:init
npm.cmd run docker:up
npm.cmd run dev
```

Open http://localhost:5173. Express binds to http://127.0.0.1:4000. MongoDB development and test services use host loopback ports 27018 and 27019. The test service uses a dedicated Compose profile, credentials and volume. The environment script creates ignored local credentials and preserves existing files.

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
npm.cmd run docker:down
```

See [Windows setup](docs/setup.md), [architecture](docs/architecture.md), [database operations](docs/database.md), [development](docs/development.md), [testing](docs/testing.md), [security](docs/security.md) and the [Phase 1 execution report](docs/phase-01-report.md). The [CodeZero review](docs/code0-experience.md) is pending execution in VS Code.
