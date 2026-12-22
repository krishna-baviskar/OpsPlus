# OpsPlus GitHub issue synchronization

## Rollout status and architecture

Local implementation. Live GitHub writes and production rollout require separate approval. The existing GitHub App connection, repository grants, signed raw-body endpoint, paginated importer, incident lifecycle, project role checks and monitoring worker remain in place. Previously, the importer read issues and converted eligible issues into incidents. It did not have an outbound queue, a dedicated public editor or a GitHub comment timeline.

The implementation adds an embedded, single-operation outbox on the incident, then extends incoming reconciliation, project-scoped issue commands, settings and the React pages. One primary issue belongs to one incident. One immutable repository ID is reserved for one project. The project key contains the organisation namespace. Default legacy workspace connections stay separate from GitHub App routing.

## Installation and permissions

1. Use the existing App and the [project installation procedure](projects.md). Keep the callback at `/api/integrations/github/callback` and signed JSON deliveries at `/api/webhooks/github` over HTTPS. Configure the webhook secret on both sides. The handler checks the signature on the original bytes before parsing. The existing uncompressed 256 KiB limit still applies.
2. Grant repository Metadata read and Issues read and write. Subscribe to Issues, Issue comment, Repository, Installation and Installation repositories where selectable. The last two include automatic installation lifecycle events. No repository administration or source-code write access is needed. The [GitHub issue endpoints](https://docs.github.com/en/rest/issues/issues) and [comment endpoints](https://docs.github.com/en/rest/issues/comments) describe the operation-specific permissions.
3. For an existing installation, have the owner review and approve updated permissions in GitHub. Select the repositories the installation may access. In OpsPlus choose the organisation, project, Settings, GitHub, then connect or reauthorize. The picker exchanges the existing grant, checks immutable repository identity, and never takes an installation ID from an issue command.
4. Open the publication preview. It requests a repository-scoped write token and looks up the repository, labels, assignees and milestones. An approval warning means access is missing or the requested scope was rejected. Check installation approval and repository access, then reload the options. Read imports use a separate token. A successful preview is not proof that a specific issue mutation will succeed.
5. Configure the same server-side names in the API and worker. Use `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_CALLBACK_URL`, `MONGODB_URI` and the existing runtime configuration. Keep `JWT_SECRET` and `CORS_ORIGIN` on the API. Reserve `GITHUB_REPOSITORY_IDS` for the legacy webhook path. Do not add an App-connected repository to that allowlist. Do not use Vite variables for secrets. Tokens are held only in process memory by configuration, installation, repository and access level. The cache shares in-flight work, refreshes before expiry and evicts rejected promises. See [installation tokens](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app).

## Operator procedure

Use a backup and a staging database before approving production changes. Build from the repository root with `npm run build`. Run the following with environment variables already injected. Do not include credential values on a command line.

| Step | Command or action |
| --- | --- |
| Inventory | `node apps/api/dist/migrate-github.js` defaults to a read-only scan. It reports duplicate identity groups, mismatched links, eligible records and disconnected legacy records. |
| Resolve conflicts | Inspect discrepancies with a project administrator. Stop when conflicts are nonzero. Do not delete incidents. Pause writes and workers during backfill. |
| Approved backfill only | `node apps/api/dist/migrate-github.js --apply` creates additive indexes, reserves existing identities and schedules connected legacy records for reconciliation. Rerun the scan and compare counts. |
| API and frontend | Deploy together through the existing Vercel services configuration. Startup also creates indexes through existing initializers. Keep the same MongoDB TLS, readiness and connection-reuse controls. |
| Worker | Deploy `npm run worker:start` separately as a supervised persistent Node service. It runs repository pages and the issue outbox alongside the existing monitoring cycle. Use the same database as the API. Never start it in a Vercel request. On Vercel each newly queued publication or bridge command starts one targeted attempt with waitUntil. The persistent worker still handles unattended retries, backlog and lifecycle changes. |
| Validate | Check health, readiness, login, project access, worker heartbeat and repository options. Use only an explicitly approved test repository for a live issue, signed webhook, public comment and closure round trip. Confirm the incident is still open after an external closure. |
| Rollback | Stop new issue work and workers, record pending and ambiguous IDs, then restore the prior API and web builds together. Retain additive fields and collections. The previous worker cannot drain the new queue. Review outstanding writes before restarting. Rollback does not undo changes on GitHub. |

The migration is additive and nontransactional. A legacy webhook-only incident without a connected installation stays unconnected. Index creation and reconciliation can consume Atlas capacity. Measure on staging before rollout.

## Contracts

All paths below use the existing authenticated `/api` routes and workspace headers. Project endpoints are relative to `/projects/:slug/github`. Use the current incident version and last bridge key for updates. Read the new state after a 409. Mutation requests require explicit confirmation. The UI never treats a 202 as a published issue.

| Method and path | Purpose |
| --- | --- |
| POST /api/incidents | Existing manual fields plus an optional UUID submission, githubOptOut and githubPublication containing repo, confirmed and fields. A queued incident returns 201 with synchronization Pending. |
| GET /bridge | Connected repositories, policy and revision |
| GET /bridge/options/:repo | Verify write access and discover supported selections |
| GET /bridge/:id | Incident link, snapshot, history, comments, job state and admin conflict information |
| POST /bridge/:id | create, link, edit, refresh, retry, comment, editComment, deleteComment, merge, remote or unlink |
| POST /bridge/settings | Administrator saves policy with compare-and-set revision |
| GET /bridge/health | Administrator metrics, worker heartbeat and 25 recent records. Optional repo filter. Counts describe current records, not lifetime operations. |
| POST /bridge/import | Administrator queues paginated import for one repository with state, optional label and updated-date bounds |
| GET /issues and /activity | Existing catalogue with added assignee, mapped priority and sort filters. Activity returns six items. |
| POST /issues/:id/convert | Convert a specific imported issue. Closed history starts as NEW and gains no verification from GitHub. |

The issue workspace creates through the incident form. Edit and comment through the linked incident. Manual links use the selected repository and an imported issue number. Reconciliation checks the immutable issue ID again. Unlink does not delete a GitHub issue. Signed comment events preserve the external author, edit time and deletion tombstone. A GitHub App comment is published as the App. The authenticated operator is retained internally.

## Field ownership and permissions

| Actor | Scope |
| --- | --- |
| Project viewer or reviewer | Read project issues. Reviewers retain existing independent verification and closure rules. |
| Engineer | Create, convert and publish within the effective project. Existing ownership rules restrict updates to unassigned or owned incidents. Public comments use the dedicated action. |
| Project administrator | Manage repository access, configure policy, resolve conflicts, unlink and retry. Editing or deleting an App comment requires matching the original OpsPlus author. |
| Worker | Recheck the active project, organisation, membership for user commands, installation, connection and immutable repository before writing. System refreshes derive state from the stored link and authorised lifecycle. |

The public editor accepts title, Markdown body, repository labels, external assignees and milestone. Raw Markdown is displayed as escaped text. No remote attachment download, private work note, resolution evidence, login credential, internal owner or membership data is copied from an incident into a GitHub body. Review all text before publishing. Secret-pattern checks are a safeguard and cannot identify every sensitive value. GitHub accounts remain external identities. They never confer membership.

Publishing is optional. With administrator automation enabled the web form preselects publication, supports opt-out and requires explicit approval of the displayed fields. An API caller using a submission ID with automation enabled and no opt-out or explicit public content uses a fixed incident-reference template. No monitoring details are included. Label mappings must already exist in GitHub. Priority mappings are optional. Multiple mapped priorities require review. The impact and urgency inputs are retained when a mapped priority is received. Existing SLA processing uses the stored incident priority.

NEW, IN_PROGRESS, ON_HOLD, RESOLVED and VERIFIED do not close issues. Optional lifecycle labels use opsplus followed by the lower-case status, with pending-verification for RESOLVED. CLOSED requests closure when enabled. CLOSED to IN_PROGRESS can reopen the issue. Cancellation closure is opt-in. A direct external state change can create a review notice. It cannot authorize an incident transition. Resolve, verify and close through the existing workflow. Public resolution or reopening messages must be deliberately published as comments.

## Persistence and recovery

- Incident fields bridge, githubRevision, githubDirty, githubLease, githubUntil, githubRequest and githubReservation are private. The incident insert also persists the proposed job. There is no gap between a successful queued insert and enqueue. Additional operations use compare-and-set and serialize per incident. The existing compound issue identity, sparse submission, reservation and correlation indexes prevent duplicate links. The partial dirty and state/due indexes support recovery.
- githubIssues keeps the searchable issue projection. githubPolicies stores a project policy and revision. githubLocks coordinates outbound work per installation. githubComments keys by repository, issue and comment. githubDeliveries retains successful issue/comment receipts for 30 days. githubHistory holds operational evidence separately from private investigation notes. Active jobs and unresolved conflicts have no expiry. The issue card shows the latest 50 comments and 30 history entries.
- Claims expire after two minutes. The worker checks the lease, rechecks authority and records send intent before external mutation. Failed requests use bounded exponential backoff with jitter, up to six attempts. Rate limits respect Retry-After and reset headers. Rejected or expired tokens are invalidated. Look for github.operation events by correlation, state and attempt. Never copy private keys or raw remote errors into logs.
- A timed-out create or comment is reconciled by its opaque marker and the configured App bot identity. If a single match cannot be established, automatic creation stops. Review the repository and correlation ID. Never issue another blind create. Exactly-once delivery across MongoDB and GitHub is not guaranteed.
- Signed events update the catalogue and signal linked records. Reconciliation fetches the current issue rather than trusting webhook order. Older snapshots are rejected. Comment tombstones prevent late events from resurrecting deleted content. Common-base comparison protects shared edits. Administrators can defer, accept GitHub or review and submit a merged draft. Concurrent GitHub changes after the final GET and before PATCH remain a race.
- Monitor a stale heartbeat, increasing retry count, disconnected repositories and unresolved conflicts in project settings. After a request is one minute overdue or its synchronization lease expires, an authorized operator can select **Retry pending request** on the incident. This reuses the saved operation and respects backoff and active leases. If pending work never advances, check the separate worker and shared database first. A working health route does not establish write access or worker execution.

## Verification and remaining boundaries

Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:integration`, `npm run build`, `npm run test:vercel -w @opsplus/api`, `npm run test:projects`, `npm run test:browser`, `npm run test:team` and `node apps/web/e2e/workspace.mjs --bridge`. Use only the isolated MongoDB test fixture for tests. The last command exercises the browser and worker with mocked GitHub in separate processes. See [preview](screenshots/github-bridge/preview-1440.png), [mobile](screenshots/github-bridge/preview-390.png) and [linked issue](screenshots/github-bridge/linked.png).

Repository option discovery and ambiguous recovery inspect at most 100 entries per request. GitHub comments are event-driven without a full historical backfill. Full GitHub-to-OpsPlus identity verification, independent per-repository policy overrides, arbitrary outbound conditions, repository label creation, attachment publication and rich Markdown rendering are not implemented. Health counts are scoped to the selected project, with a deployment-wide worker heartbeat. Completion, secondary projections, notifications and history are separate writes and may diverge after a crash. No production migration or real GitHub issue mutation was used to validate this build.
