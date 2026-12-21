# API reference

Phase 3 adds authenticated `GET /api/auth/assignees`. It returns up to 500 active engineers and administrators ordered by display name and ID. Each entry contains only `id` and `name`.

The web client requests reload support with `X-OpsPlus-Session: tab` on login. Browser login and restore also include the authorised organisation directory so the workspace can render immediately. Use a same-origin `/api` deployment. POST the returned `sessionId` as JSON to `/auth/session` with the matching HttpOnly cookie to receive the current user, original token and remaining lifetime. Include `logout: true` to delete that cookie. Other clients can keep using bearer authentication without cookies.

The local base URL is `http://127.0.0.1:4000/api`. Use `Content-Type: application/json` for request bodies. Authentication and incident routes are enabled by `JWT_SECRET`. All incident routes and `/auth/me` require `Authorization: Bearer <accessToken>`. Incidents are addressed by MongoDB `_id`. Search accepts the human-readable incident number.

| Method and path                  | Behavior and success status                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| GET /health                      | Public liveness, 200                                                                  |
| GET /ready                       | Public MongoDB readiness, 200 or 503                                                  |
| POST /auth/login                 | Accept email and password, return user and 15-minute bearer token, 200                |
| POST /auth/session               | Restore the original session or clear its cookie, 200                                |
| GET /auth/me                     | Return current user and role, 200                                                     |
| POST /incidents                  | Create a manual incident, 201                                                         |
| GET /incidents                   | Return filtered page, 200                                                             |
| GET /incidents/dashboard | Up to six recent table rows and chart points for the latest 100 authorised incidents |
| GET /projects/:slug/github/activity | Up to six latest synced issue summaries for the authorised project |
| GET /incidents/stats             | Return total and counts by status, source and priority, 200                           |
| GET /incidents/:id               | Return incident details, 200                                                          |
| GET /incidents/:id/activity      | Return chronological audit history to ADMIN, ENGINEER and REVIEWER, 200               |
| PATCH /incidents/:id/assignment  | Set or clear ownership, 200                                                           |
| POST /incidents/:id/notes        | Add an internal work note, 200                                                        |
| POST /incidents/:id/transitions  | Apply an allowed lifecycle transition, 200                                            |
| POST /incidents/:id/verification | Record evidence and apply the resulting transition, 200                               |
| POST /webhooks/github            | Handle a signed GitHub event, 201 for new incident or 200 for replay or ignored event |

## Create a manual incident

ADMIN and ENGINEER can submit:

```json
{
  "shortDescription": "Checkout fails",
  "description": "Customers cannot complete a ticket booking.",
  "category": "Application",
  "serviceName": "Evenity",
  "environment": "Production",
  "impact": 1,
  "urgency": 1
}
```

Optional fields are `subcategory`, `tags`, `assignedTo` and `assignmentGroup`. The API owns the source, incident number, status, priority, actor, timestamps and timeline. Category and environment enums are defined in the [input schemas](../apps/api/src/modules/incidents/inputs.ts).

## List incidents

Parameters include `page` (1–1000), `pageSize` (1–100), `status`, `source`, `priority`, `assignedTo`, `search`, `sort` and `order`. Defaults are page 1, 20 items sorted by `createdAt` descending. Sort also supports `updatedAt` and `incidentNumber`. Search is a case-insensitive incident-number prefix after normalization or MongoDB text search on the title. List items omit long descriptions and verification text. The detail route includes them.

Successful list responses wrap `items` and `pagination` (`page`, `pageSize`, `total`, `totalPages`) inside `data`.

## Write requests

Send the currently displayed `version` as `expectedVersion` for every write to an existing incident. A conflict requires a reload before resubmitting. Read the latest version from the response after each successful write.

- Assignment accepts `assignedTo` and `assignmentGroup`. Send `null` to clear a field. Engineers can claim unassigned incidents or release their own assignments.
- Notes accept `text`, up to 2,000 characters. ADMIN and ENGINEER can post.
- Transitions accept `toStatus` and the applicable `reason`, `resolutionCode` or `resolutionNotes`.
- Verification accepts `method` (`MANUAL_TEST`, `AUTOMATED_TEST` or `OTHER`), `testPerformed`, `expectedResult`, `actualResult`, `passed`, and optional `verificationNotes` and `evidenceReferences`. See [lifecycle rules](incident-lifecycle.md).

```json
{
  "expectedVersion": 2,
  "method": "MANUAL_TEST",
  "testPerformed": "Completed a demo seat booking.",
  "expectedResult": "A digital ticket is issued.",
  "actualResult": "The ticket appeared in the booking account.",
  "passed": true
}
```

## Responses

Phase 2 returns `{ success: true, data, requestId }` or `{ success: false, error: { code, message }, requestId }`. `X-Request-Id` also carries the correlation identifier. Existing health routes retain their Phase 1 response shapes.

| Status | Example code or meaning                                          |
| ------ | ---------------------------------------------------------------- |
| 400    | INVALID_INPUT, INVALID_JSON or INVALID_WEBHOOK_JSON              |
| 401    | UNAUTHENTICATED or INVALID_WEBHOOK_SIGNATURE                     |
| 403    | FORBIDDEN, INDEPENDENT_REVIEW_REQUIRED or REPOSITORY_NOT_ALLOWED |
| 404    | INCIDENT_NOT_FOUND or NOT_FOUND                                  |
| 409    | VERSION_CONFLICT, INVALID_STATUS_TRANSITION or ACTIVITY_LIMIT    |
| 413    | BODY_TOO_LARGE                                                   |
| 415    | UNSUPPORTED_MEDIA_TYPE or UNSUPPORTED_ENCODING                   |
| 422    | INVALID_ASSIGNEE, REASON_REQUIRED or RESOLUTION_REQUIRED         |
| 429    | LOGIN_RATE_LIMIT                                                 |
| 500    | INTERNAL_ERROR                                                   |
| 503    | DATABASE_UNAVAILABLE or failed readiness                         |

## Phase 4 service monitoring

All paths use the /api prefix and bearer authentication. Monitoring writes require ADMIN. Registration accepts name, endpointUrl and environment (Production, Staging or Development). Optional fields include serviceType (API or WEBSITE), description, critical, ownerGroup, intervalSeconds (30–3600), timeoutMs (500–10000), failureThreshold and recoveryThreshold (1–10), and expectedStatusCodes (up to ten 2xx codes).

| Method     | Path                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------- |
| GET, POST  | /monitoring/services                                                                              |
| GET, PATCH | /monitoring/services/:id                                                                          |
| POST       | /monitoring/services/:id/enable, /monitoring/services/:id/disable, /monitoring/services/:id/check |
| GET        | /monitoring/services/:id/history?days=1, /monitoring/overview, /monitoring/worker-status          |
| GET        | /automation/rules                                                                                 |
| GET        | /slas/policies, /slas/overview, /slas/incidents, /incidents/:id/sla                               |
| GET        | /notifications, /notifications/unread-count                                                       |
| PATCH      | /notifications/:id/read                                                                           |
| POST       | /notifications/read-all                                                                           |

PATCH supports the timing, thresholds, expected codes, criticality and owner group. An immediate check queues work. Repeated manual requests within 30 seconds return 409. The service list and active SLA list return up to 100 records. History returns up to 50 recent checks plus aggregates for 1, 7 or 30 days.

## Phase 5 hardening

API responses carry X-Request-Id and Cache-Control no-store. Ordinary JSON requests accept uncompressed bodies up to 32 KiB. Rate-limited sign-in returns 429 and Retry-After. A conflicting monitored incident reopening returns 409 ACTIVE_OUTAGE. See the [release validation](phase-05-report.md).
## Projects and GitHub App

See [project routes, request fields and scope rules](projects.md#api). Authenticated workspace calls accept the X-Project header. Use a project slug for scoped requests and all for aggregate reads. Legacy clients without a header create manual records in the default workspace.

## Accounts and organisation workspaces

All paths below follow /api. Use JSON and the existing authenticated session for protected requests. See [setup and operational limits](collaboration.md).

| Method and path | Request and effect |
| --- | --- |
| POST /auth/register | name, email, password, confirmPassword, question, answer and optional invitation token. Returns a recoveryKey once. Sign in immediately. |
| POST /auth/security-question | Authenticated currentPassword, question and answer. Returns a new recoveryKey. |
| POST /auth/forgot-password | email and recoveryKey. Returns the security question. |
| POST /auth/recover | email, recoveryKey, answer, password and confirmPassword. Replaces the key and invalidates sessions. |
| GET /auth/recovery-options | Whether older accounts can use email recovery. |
| POST /auth/request-reset-email | Optional reset email for previously verified or legacy users. |
| POST /auth/reset-password | token, password and confirmPassword. Invalidates old sessions. |
| GET or PATCH /auth/profile | Read account information or change name. |
| POST /auth/change-password | currentPassword, password and confirmPassword. Sign in again. |
| GET or POST /organisations | List current memberships and invitations, or create a workspace and become its owner. |
| GET or PATCH /organisations/:org | Read the permitted team, activity and workload or update settings and onboarding. |
| POST /organisations/:org/transfer or /archive | Owner password and version required. Transfer also takes the successor's id. |
| PATCH /organisations/:org/members/:id | version, role, status and projects array of project and role pairs. Removal revokes access. |
| POST /organisations/:org/invitations | Invite by email with role and project grants. |
| POST /organisations/:org/invitations/:id/:action | Resend or revoke a pending invitation. |
| POST /invitations/preview | Inspect an invitation by token. |
| POST /invitations/accept or /decline | Matching account and private invitation token. Previously verified addresses can also use the current inbox id, slug and version. |

Send X-Organisation with the selected organisation slug for scoped operations. Use the project identifier returned by the server. Refresh the organisation after a version conflict before resubmitting. Never log link fragments or include tokens in query strings.

## Diagnosing slow requests

Match the browser's X-Request-Id to the API request log. The Vercel handler reports the time spent waiting for shared initialization in the Server-Timing header. HTTP durationMs starts after that wait. Successful tab sign-ins include timings.lookupMs, timings.passwordMs and timings.directoryMs in the log. Session restoration includes timings.sessionMs and timings.directoryMs. All values are milliseconds. Compare repeated cold and warm requests before changing compute or database regions.
