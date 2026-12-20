# CodeZero review 1 — OpsPlus architecture

19 December 2026 · VS Code, CodeZero Chat · `feature/phase-06-final-release`

The review traced a report from the React workspace through Express and MongoDB, then examined how the monitoring worker updates incidents. CodeZero identified a case where a recovery sample can be cleared without a matching incident activity entry.

## Activity 1 — Architecture Review and Monitoring Reliability

**AI development tool** · Code0 VS Code Extension

**Date** · 19 December 2026

### Objective

I used Code0 to review the architecture of OpsPlus, focusing on maintainability, separation of concerns, incident processing, frontend contracts and background monitoring reliability.

### Code0 assistance

Code0 traced the React frontend, Express API, authentication, MongoDB persistence, incident engine and monitoring worker. It identified three improvement areas.

1. Monitoring could acknowledge a sample after its incident activity write matched zero documents.
2. Monitoring routes and the worker shared responsibility for scheduling and database writes.
3. The frontend duplicated lifecycle rules and hid an action the API allowed for the resolving administrator.

Code0 also questioned whether the web workspace needed its direct Ajv development dependency.

### Independent verification

The monitoring regression reproduced the lost acknowledgement on the original code. Source inspection confirmed that the API allowed the resolving administrator to return the incident to investigation with a reason, while the UI hid the action. The follow-up kept Ajv because removing the direct dependency had previously left npm with an invalid peer relationship.

### Implementation and testing

Code0 performed a read-only review. Codex performed the separate follow-up. It added explicit monitoring write outcomes, centralized scheduling operations, made the frontend consume server-provided actions, and shared incident form contracts.

The follow-up passed 101 automated tests, lint, type checking, both production builds and the existing Chrome journey. The worker restart case used a second engine instance to drain the persisted sample.

### Outcome and evidence

Retryable monitoring conflicts now retain the pending sample. The resolving administrator can return the incident to investigation while independent verification remains enforced. The follow-up changes are local. The screenshot and transcript appear below. [Implementation and regression results](codezero-review-1-follow-up.md)

## Chat evidence

![CodeZero Chat showing the end of the prompt, the read-only review and the first finding](screenshots/codezero-screen/image.png)

### Visible prompt excerpt

> Reference actual source files and functions. Recommend three concrete improvements, explaining why each improvement is necessary.
>
> Do not rewrite the application or modify files without my approval. Preserve all existing functionality.

## CodeZero response

The following text comes from the supplied transcript, formatted with headings.

I’ll inspect the working tree and trace the frontend, API, authentication, incident handling, and monitoring worker. I’ll keep the review read-only and tie the three recommendations to source files.

Checked its playbooks

Ran 15 commands

1 did not complete

The incident service already uses optimistic locking for human changes. The worker writes incident activity through separate paths, and the React detail page repeats lifecycle rules from the API. I’ll check where those paths can diverge.

Ran 4 commands

I reviewed the OpsPlus working tree on feature/phase-06-final-release. The most consequential weakness is in monitoring recovery: the worker can clear a pending sample even when its incident activity write matched no document. I also found lifecycle rules duplicated across the API and React, and monitoring routes that own persistence and scheduling decisions. This was a static source review. I made no file changes and did not run the application or test suites.

## How the repository fits together

### React frontend

main.tsx mounts React Router and TanStack Query. App holds the session in memory, handles expiry and sign-out, and lazy-loads the dashboard, incident explorer, creation form, incident detail, and reliability pages. workspace.ts provides the authenticated fetch wrapper and query hooks. status-api.ts separately handles the public health and readiness endpoints. main.tsx · App.tsx · workspace.ts · status-api.ts

### Express and MongoDB

server.ts opens MongoDB and initializes the modules before listening. createApp mounts the routers and handles HTTP errors. phase2Routes wires auth, incidents, GitHub, and monitoring. Users and incidents use Mongoose models, while monitoring uses native MongoDB collections through the same connection within each process. server.ts · app.ts · phase2.ts · mongoose.ts

### Authentication

auth normalizes email, rate-limits login attempts in a process-local map, verifies scrypt password hashes, and issues 15-minute bearer tokens. authenticate checks the token and reloads the active user by ID and token version, so the API uses the current role and can reject revoked sessions. permit enforces role checks. auth.ts · password.ts

### Incident engine

Manual creation and GitHub ingestion enter incidentService. changeStatus and verify enforce lifecycle rules and evidence requirements. repository.update atomically writes the change, increments the version, and appends the audit entry. Unique MongoDB indexes protect GitHub issue identity, monitoring signal identity, and one active incident per monitor. service.ts · repository.ts · model.ts

### Monitoring worker and release

The worker runs separately from Express. It writes a heartbeat, claims due checks with expiring leases, persists pending samples, then drains them into history and incident activity. reconcile evaluates SLAs and creates in-app notifications. Root npm scripts coordinate the two workspaces, Compose defines separate development and test databases, and CI covers unit, integration, and browser tests. The Render blueprint defines separate web, API, and worker services. monitoring.worker.ts · engine.ts · package.json · compose.yaml · ci.yml · render.yaml

## Three improvements, in priority order

### 1. Give the incident module ownership of automated incident writes

engine.drain creates monitoring incidents and appends recovery or repeat-outage activity directly. engine.reconcile also writes SLA activity directly. These paths use separate audit limits: 180 entries for monitoring activity, 190 for SLA activity, and 200 for human changes. In drain, the recovery or repeat-outage update can match zero documents because the incident reached its audit limit or closed during processing. The worker still clears pending, so the sample can appear in check history without its corresponding incident activity. Add incident operations for recording monitoring signals and SLA events, with explicit outcomes for applied, already recorded, skipped by policy, and retryable conflict. Preserve existing deduplication keys, version checks, and audit limits, and test how each outcome affects sample acknowledgement. engine.ts · engine.ts · repository.ts

### 2. Put monitoring operations behind a service shared by the routes and worker

monitoringRoutes reaches through Engine into raw collections for monitor settings, manual scheduling, history, SLA queries, and notifications. It writes next, lease, and pending conditions that must stay aligned with engine.check and engine.drain. The API and worker also duplicate incident counter initialization. Move scheduling guards and persistence into named operations such as requestCheck, updateSettings, and getHistory, and extract the shared storage initialization. This gives lease and scheduling changes one owner while preserving routes, response shapes, polling cadence, and worker recovery behavior. monitoring/routes.ts · engine.ts · phase2.ts · monitoring.worker.ts

### 3. Make the API the source of truth for incident actions and consolidate the frontend contract

Detail.actions repeats role, ownership, and transition rules from incidentService. It already diverges: the UI hides Return to investigation from an admin who resolved the incident, while changeStatus allows that admin to return it with a reason. The independent-review rule is enforced in verify. Have incident detail expose actor-specific allowed actions derived from the same policy used for mutations, while keeping server-side authorization on every write. Put shared field limits, enums, and the priority calculation in a small contract module. Create.tsx currently repeats API validation and imports priority directly from the API source tree. As part of that cleanup, verify removal of the web app’s direct ajv dev dependency with a clean install, build, and tests. I found no repository configuration or source importing it, and the lockfile lists it as an optional peer of the form resolvers package while the creation form uses its Zod adapter. Detail.tsx · service.ts · service.ts · Create.tsx · inputs.ts · web package.json · package-lock.json

## Independent source checks

| Finding | What the code shows |
| --- | --- |
| Recovery events | The [worker](../apps/api/src/modules/monitoring/engine.ts) checks `activity.179` and clears the pending sample without inspecting the update count. The SLA guard checks `activity.189`. The [human write path](../apps/api/src/modules/incidents/repository.ts) checks `activity.199`. These zero-based guards stop writes at 179, 189 and 199 existing entries respectively. CodeZero described them as 180, 190 and 200. |
| Scheduling | [Monitoring routes](../apps/api/src/modules/monitoring/routes.ts) and the [worker engine](../apps/api/src/modules/monitoring/engine.ts) both write scheduling fields. |
| Incident actions | [Detail.tsx](../apps/web/src/pages/Detail.tsx) hides both review actions from the resolver. The [API](../apps/api/src/modules/incidents/service.ts) handles returning an incident to investigation separately from verifying it. |
| Ajv | The [dependency review](security/dependency-audit.md) records a prior peer dependency conflict. Removing Ajv requires a clean installation and dependency-tree check before deciding. |

The checks in this section were static. The separate implementation and runtime verification are recorded in the follow-up report.

[Implementation and regression results](codezero-review-1-follow-up.md) · [Return to the CodeZero activity log](code0-experience.md)
