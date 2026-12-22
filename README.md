<div align="center">

# OpsPlus

**Open-source incident management for teams that use GitHub**

OpsPlus helps engineering teams monitor services, turn incident reports into GitHub issues and verify fixes before closing incidents.

**Free to self-host, forever.** Run the web app, API, background worker and MongoDB database on your own infrastructure. You control where incident data is stored and who can access it. The [MIT license](LICENSE) lets you use this version indefinitely without subscription fees. Hosting and third-party services may cost extra.

[Self-host OpsPlus](docs/runbook.md) · [Run locally](#run-locally) · [Open OpsPlus](https://opspluse.vercel.app) · [Watch the 3:36 tour](https://raw.githubusercontent.com/krishna-baviskar/OpsPlus/main/docs/opsplus-demo.mp4)

[![CI](https://github.com/krishna-baviskar/OpsPlus/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/krishna-baviskar/OpsPlus/actions/workflows/ci.yml)
[![Node.js 24 or 26](https://img.shields.io/badge/Node.js-24%20%7C%2026-28754A?style=flat-square&logo=nodedotjs&logoColor=white)](docs/setup.md)
[![TypeScript](https://img.shields.io/badge/TypeScript-API%20%2B%20Web-245CAA?style=flat-square&logo=typescript&logoColor=white)](docs/architecture.md)
[![React and Vite](https://img.shields.io/badge/React-Vite-334467?style=flat-square&logo=react&logoColor=61DAFB)](apps/web)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-116047?style=flat-square&logo=mongodb&logoColor=white)](docs/database.md)
[![GitHub App](https://img.shields.io/badge/GitHub-Issue%20sync-24292F?style=flat-square&logo=github&logoColor=white)](docs/github-bridge.md)
[![Code0 in VS Code](https://img.shields.io/badge/Code0-VS%20Code%20extension-6846D4?style=flat-square)](docs/code0-experience.md)
[![Vercel guide](https://img.shields.io/badge/Vercel-Deploy%20guide-141414?style=flat-square&logo=vercel&logoColor=white)](docs/vercel.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE)

</div>

**Want to keep incident details private?** Review what you share before enabling [GitHub sync](docs/github-bridge.md) or other integrations. Published content leaves your infrastructure and follows the destination's access settings.

[User handbook](docs/handbook.md) · [Troubleshooting](docs/troubleshooting.md) · [All guides](docs/README.md)

[![OpsPlus product tour showing the application and chapter guide](docs/screenshots/tour.jpg)](https://raw.githubusercontent.com/krishna-baviskar/OpsPlus/main/docs/opsplus-demo.mp4)

[Download MP4](docs/opsplus-demo.mp4) · [Read the transcript](docs/demo-transcript.md) · [Run a viewer sandbox](docs/demonstration-guide.md)

If OpsPlus helps your team, **star this repository** or share the [product tour](https://github.com/krishna-baviskar/OpsPlus#opsplus) with someone who handles on-call incidents. To help shape the project, [join the discussion on open issues](https://github.com/krishna-baviskar/OpsPlus/issues) or [contribute a fix](CONTRIBUTING.md).

The tour combines local browser recordings and screenshots with synthetic incidents and simulated providers. If GitHub shows a file-size notice, choose **Download raw file**. The guides describe the code on `main`. A hosted installation can have different features depending on configuration, permissions and deployment.

## Start with your task

| I want to… | Where to go | Guide |
| --- | --- | --- |
| Join a team | Open the private invitation and use the invited email | [Sign-in and invitations](docs/handbook.md#join-a-workspace) |
| Start my own workspace | Create Account → organisation setup → first project | [Team setup](docs/collaboration.md) |
| Connect more than one repository | Projects → New Project → GitHub, or project Settings | [Repository setup](docs/projects.md) |
| Find an issue or publish a report | GitHub Issues or Create incident | [Two-way sync](docs/handbook.md#work-with-github) |
| Fix a customer problem | My work → incident → Start investigation | [Incident walkthrough](docs/handbook.md#handle-an-incident) |
| Check a fix independently | Verification centre → Review resolution | [Transition rules](docs/incident-lifecycle.md) |
| Monitor an API | Monitoring → Register service | [Approved endpoints](docs/monitoring-security.md) |
| Recover access or fix a failed sync | Find the visible symptom and check the next safe action | [Troubleshooting](docs/troubleshooting.md) |
| Run the stack or deploy it | Local services, Vercel, MongoDB and worker | [Quick start](#run-locally) · [Runbook](docs/runbook.md) |

## Accounts, teams and access

Choose **Continue with Google**, **Continue with GitHub**, or email and password. Password registration asks for a private security question. Store the recovery key separately. Basic registration works without a mail provider. Invitation delivery by email is optional.

If a provider returns the email of an existing OpsPlus account, sign in with an existing method and confirm the connection under **My profile → Connected Accounts**. Use the same browser within ten minutes. Sensitive account changes require a recent sign-in. Social-only users can set their first password there. Keep at least one working sign-in method.

**GitHub sign-in and GitHub repository access are separate.** Signing in identifies you. Installing the GitHub App grants access to selected repositories. Disconnecting GitHub login leaves repository installations in place.

| Role | Responsibility |
| --- | --- |
| Organisation owner | Manage the organisation, administrators, ownership and archive |
| Organisation administrator | Manage ordinary members, settings and projects |
| Member | Access explicitly granted projects |
| Project administrator | Manage a project and its operational work |
| Engineer | Investigate eligible incidents, record findings and resolve |
| Reviewer | Test resolutions, reject failed fixes and close verified incidents |
| Viewer | Inspect permitted records without operational writes |

Use the organisation switcher first, then choose a project. **All Projects** aggregates permitted work. A direct link does not give someone membership. [Account security](docs/oauth.md) · [Membership and invitations](docs/collaboration.md)

## Connect GitHub and manage issues

1. Open **Projects → New Project**. Enter the project details and owner. For an existing project, open **Settings → GitHub**.
2. Paste one repository URL per line, for example `https://github.com/owner/repository`. Select **Connect GitHub** or **Use existing installation**. Complete the authorization and select the matching repositories.
3. Review synchronization rules and team roles. Create the project or save the connection. A repository belongs to one project. Use **Add another repository** only for a different repository.
4. Check the last successful sync, processed count and history. Open **View GitHub issues** to search, filter and inspect matches. The catalogue can include issues that did not qualify for automatic incident creation.
5. To publish in the opposite direction, choose a specific project, open **Create incident**, select **Also create an issue on GitHub** and review the public preview. Approve publication, save and check for the returned issue number. Keep investigation details and credentials out of public fields.

Read imports need Metadata and Issues read access. Publishing needs **Issues read and write**, approval on the installation and a running worker. The project policy controls shared fields, labels, comments and lifecycle writes. Resolve conflicting changes before retrying. Closing an issue on GitHub never verifies an OpsPlus fix.

[GitHub App setup](docs/projects.md#operator-setup) · [Sync policies, recovery and migration](docs/github-bridge.md) · [Legacy webhooks](docs/github-integration.md) · [Publication preview](docs/screenshots/github-bridge/preview-1440.png)

## Run an incident from report to closure

Reports enter manually, through an eligible GitHub issue or through confirmed monitoring failures. Start with **Dashboard** for activity and totals, **All incidents** for search and filters, and **My work** for assignments.

```mermaid
flowchart LR
  N[New] --> I[In progress]
  N --> X[Canceled]
  I --> H[On hold]
  H --> I
  I --> R[Resolved]
  R -->|Failed test| I
  R -->|Independent pass| V[Verified]
  V --> C[Closed]
  C -->|Admin reopens| I
```

- **Report** the symptom, affected service, environment, impact and urgency. Check for existing work before creating another record.
- **Investigate** with an owner, private work notes and timeline evidence. Record a reason for a hold.
- **Resolve** with a resolution code, explanation and repeatable test. A different eligible reviewer records expected and actual results.
- **Verify** a passing fix, then close. Reject a failed fix to send it back to investigation. An administrator can reopen a closed incident with a reason.

### Priority and deadlines

Impact and urgency use levels 1–3. Level 1 is highest. The matrix shows the initial manual priority.

| Impact ↓ / Urgency → | 1 | 2 | 3 |
| --- | --- | --- | --- |
| 1 | P1 | P2 | P3 |
| 2 | P2 | P3 | P4 |
| 3 | P3 | P4 | P4 |

| Target | P1 | P2 | P3 | P4 |
| --- | --- | --- | --- | --- |
| First response | 5 min | 15 min | 1 h | 4 h |
| Resolution | 1 h | 4 h | 24 h | 72 h |

Both clocks start at creation. Holds count. The final 20% of an open target is at risk. First investigation and first resolution stop the respective clocks. Reopening retains the original cycle. [SLA policy](docs/sla-policy.md) · [Verification evidence](docs/incident-lifecycle.md)

## Monitoring and notifications

An operator approves exact HTTPS endpoints. An administrator registers a service with environment, criticality and ownership. The worker checks it on schedule. By default, three consecutive failures trigger a down incident and two successes restore health. Further failures correlate with the active record. A green endpoint adds recovery evidence. Human verification is still required.

Use **Service levels** to review deadlines and **Notifications** to open the affected incident. Read status is personal. Private work notes stay out of notifications. [Monitoring architecture](docs/monitoring-architecture.md) · [Routing](docs/automation-rules.md) · [Notification delivery](docs/notification-engine.md)

## Run locally

Install Git, Node.js 24 or 26 with npm, and Docker Compose. The commands below use the repository root. On Windows use `npm.cmd` if PowerShell blocks npm scripts.

```sh
git clone https://github.com/krishna-baviskar/OpsPlus.git
cd OpsPlus
npm ci
npm run env:init
npm run docker:up
npm run dev
```

In a second terminal, start the worker for scheduled checks, notifications and GitHub jobs.

```sh
npm run dev:worker
```

Open [the web app](http://localhost:5173) and create an account. Check [API health](http://127.0.0.1:4000/api/health) and [database readiness](http://127.0.0.1:4000/api/ready). The development database defaults to port 27018. Tests use a separate instance on 27019. Keep generated secrets in ignored files. Never point tests at a shared database.

For a local administrator and a separate reviewer see [Windows setup](docs/setup.md). To try the UI without writing records see the [viewer sandbox](docs/demonstration-guide.md).

## Architecture and deployment

```mermaid
flowchart LR
  U[Browser] -->|Other paths| W[Vite and React]
  U -->|/api| A[Express API]
  A --> DB[(MongoDB)]
  A --> P[Google and GitHub OAuth]
  G[GitHub App] -->|Signed webhooks| A
  Q[Separate worker] <--> DB
  Q -->|Issue updates| G
  Q --> M[Approved HTTPS services]
```

| Component | Responsibility |
| --- | --- |
| [apps/web](apps/web) | React, TypeScript, Vite, browser routing, forms and query cache |
| [apps/api](apps/api) | Express, validation, JWT sessions, organisation and project access, incident rules and integrations |
| [Database](docs/database.md) | Mongoose models and native MongoDB collections, indexes, temporary OAuth records and durable sync jobs |
| [Worker](docs/monitoring-worker.md) | Monitoring, incident reconciliation, notifications and GitHub synchronization |
| [vercel.json](vercel.json) | Public API routing and frontend fallback on the same domain |

Deploy from the repository root. Vercel serves `api` and `web`. Run the worker on a separate supervised host with the same database and integration configuration. The frontend uses relative `/api` paths. No internal service binding is required.

| Integration | Public path |
| --- | --- |
| Google login | `/api/auth/google/callback` |
| GitHub login | `/api/auth/github/callback` |
| Repository installation | `/api/integrations/github/callback` |
| Signed GitHub events | `/api/webhooks/github` |

[Configuration by feature](docs/runbook.md) · [Vercel services](docs/vercel.md) · [Security controls](docs/security.md) · [API reference](docs/api-reference.md)

## AI development experience

I used the **Code0 VS Code extension** throughout OpsPlus development for code review, debugging and issue resolution. I asked it to trace actual functions and explain the effect of a failure. I checked the findings against the code before accepting changes. Here are five tasks from the documented review.

| Where I used Code0 | What I did with the finding |
| --- | --- |
| Trace the incident lifecycle across React, Express and MongoDB | Identified which component owns each write and where to inspect a missing event |
| Debug a missing recovery event | Reproduced a worker acknowledging a failed write and retained retryable samples |
| Review monitoring responsibilities | Consolidated scheduling and storage logic in the engine shared by the API and worker |
| Compare reviewer actions with API permissions | Restored the administrator's ability to return work for investigation while preserving independent verification |
| Review an apparently unused Ajv dependency | Checked the peer dependency history and kept it to avoid an invalid npm tree |

Code0 supplied the read-only review. The implementation and regression checks were completed separately with Codex. [How I used Code0](docs/code0-experience.md) | [Chat screenshot and transcript](docs/codezero-review-1.md#chat-evidence) | [Fixes and test evidence](docs/codezero-review-1-follow-up.md)

## Verify changes

```sh
npm run docker:test:up
npm run typecheck
npm run lint
npm test
npm run test:integration
npm run build
npm run test:vercel -w @opsplus/api
```

Browser suites require local Chrome. Run them sequentially because some share ports. [Browser commands and release checklist](docs/runbook.md#verify-a-release)

## Project policies and community

- [MIT License](LICENSE) — copyright & reuse terms for OpsPlus source code.
- [Contributing guide](CONTRIBUTING.md) — local setup, pull request workflow, and verification checklist.
- [Accessibility statement](ACCESSIBILITY.md) — implemented accessibility practices, automated test scope, and how to report barriers.
- [Security policy](SECURITY.md) — private vulnerability reporting and operator security references.

## Get help

Start with the [symptom guide](docs/troubleshooting.md). If the problem persists, [open an issue](https://github.com/krishna-baviskar/OpsPlus/issues/new) with the page, approximate UTC time, version, expected result, actual result and sanitized request ID. Never post private invitation links, recovery keys, cookies, tokens, environment files or customer records.

[Privacy Policy](https://opspluse.vercel.app/privacy) · [Terms of Service](https://opspluse.vercel.app/terms) · [Policy source](apps/web/src/legal/legalContent.ts) · [Documentation index](docs/README.md)

---

**Author & Maintainer:** Krishna Baviskar · **Email:** [krishnabaviskar40@gmail.com](mailto:krishnabaviskar40@gmail.com)

