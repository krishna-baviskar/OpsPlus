# Project workspaces and GitHub App

In [organisation workspaces](collaboration.md), use Team to invite collaborators and manage project access. Legacy workspaces retain the previous membership controls.

## Where to paste repository links

1. Sign in as an OpsPlus administrator. Open **Projects > New Project**. Give the project a stable lowercase identifier. Choose an administrator as owner.
2. In **GitHub**, paste one URL per line, for example `https://github.com/owner/repository`. A trailing slash or .git is accepted. Choose **Connect GitHub** for a new installation or **Use existing installation**. Complete GitHub authorization in the new tab. Return to OpsPlus and check the repositories to connect. Submitted URLs must match the authorized list. Leave the list blank to create an unconnected project.
3. Review the issue rules. Select team roles. Choose **Create Project**. Each connection queues a job. Project creation and individual connections are separate writes. If one fails, open **Project settings** and retry only the missing connections.
4. Open **GitHub Issues** to see imported issues, search titles, filter, visit GitHub or convert an unlinked open issue. **Project settings** also provides manual sync, metadata refresh, disconnect, reconnect, history, general settings, membership, rules and archive. Monitoring, service levels and notifications use the adjacent links.
5. Use the sidebar dropdown to switch projects. **All Projects** aggregates permitted workspaces. Direct links such as `/dashboard#p=ultron` and `/projects/issues#p=ultron` preserve selection across navigation and login. The last four identifiers are saved per user in session storage. Use non-sensitive identifiers.

![Repository selection with a local GitHub fixture](screenshots/projects/connect.png)

![Imported synthetic issue and linked incident](screenshots/projects/issues.png)

[Desktop project cards](screenshots/projects/projects.png) · [Mobile layout](screenshots/projects/mobile.png)

## Operator setup

Use an organization-controlled [GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app). Configure it once per environment.

- Set the homepage to the public OpsPlus web origin. Set **Callback URL** to `https://ops.example.com/api/integrations/github/callback`, substituting the actual public API host. Enable **Request user authorization (OAuth) during installation**. Use the callback flow, leaving the separate setup URL blank. Generate the client secret for exchanging the callback code. Generate a private key for installation tokens.
- Set the active webhook to `https://ops.example.com/api/webhooks/github`, JSON, with an independent high-entropy secret of at least 32 characters. Subscribe to Issues, Issue comment and Repository events. Installation and installation repository events handle access changes. Expose only the necessary routes through a trusted HTTPS proxy. Preserve raw webhook bytes and strip authorization headers, callback query strings and request bodies from access logs.
- Grant **Metadata read** and **Issues read** for importing issues. For bidirectional publishing, edits, comments and lifecycle updates, grant **Issues read and write** and approve the updated installation permissions in GitHub. Select individual repositories at installation. No repository contents (source code) or administration permission is needed. The connecting human must administer each selected repository and be an OpsPlus administrator. Organization installation approval may be required. See [two-way synchronization](github-bridge.md) for policy and write controls.
- Configure the following on the API and worker through a secret manager or ignored apps/api/.env. Use the production HTTPS origin for CORS_ORIGIN. Never use VITE_ for these fields.

```dotenv
GITHUB_APP_ID=<numeric App ID>
GITHUB_APP_SLUG=<slug from github.com/apps/...>
GITHUB_CLIENT_ID=<client ID>
GITHUB_CLIENT_SECRET=<client secret>
GITHUB_APP_PRIVATE_KEY="<PEM with escaped \n line breaks>"
GITHUB_WEBHOOK_SECRET=<distinct random webhook secret>
GITHUB_CALLBACK_URL=https://ops.example.com/api/integrations/github/callback
```

Run `npm.cmd run dev` and `npm.cmd run dev:worker` in separate terminals. For production build both workspaces, run the API with `npm.cmd start -w @opsplus/api`, serve the web build with history fallback and an API proxy, and run `npm.cmd run worker:start`. Preserve the existing verified MongoDB TLS, JWT and destination policies. The API and worker must use the same database. Synchronize host clocks. Test with an authorized non-production installation before rollout.

Leave GITHUB_REPOSITORY_IDS unset for App-only installations. Existing [legacy hooks](github-integration.md) can still use explicitly reserved IDs and the configured webhook secret. Do not use both ingestion modes for one repository. Legacy incident identities are reserved to their original workspace.

The API exchanges the single-use callback state and code for a [GitHub user token](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app). It checks [user-accessible installations and repositories](https://docs.github.com/en/rest/apps/installations) for the configured App. Only repository names are returned to the authenticated client. Short-lived grants bind the authenticated OpsPlus user, project identifier and a random ticket. The API verifies the repository again by numeric ID using a [repository-restricted installation token](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app). User tokens are discarded after discovery; installation tokens are cached only in process memory per repository and access level until shortly before expiry (never persisted in MongoDB). No arbitrary URL is fetched.

## Data and permissions

One MongoDB database serves the organization. The unique immutable project slug is the projectId reference. The projects collection embeds up to 200 distinct memberships, issue preferences and a bounded settings history. An index on members.id and archived supports discovery. GitHub installation IDs live on repository connections and temporary grants. The githubGrants collection has unique state and a ten-minute TTL. Expiry is checked at read time. The repositories collection uses a unique numeric ID, including after disconnect or archive. A repository can reconnect only to its original project. This prevents ambiguous ownership of historical incidents.

The githubIssues collection uniquely indexes repositoryId and issue id. A second index supports project and updated time. Incident links reuse the original atomic GitHub identity index. The global incident sequence, optimistic version checks, audit entries and verification policy remain in force. Monitors carry projectId and checks inherit their immutable service parent. Notifications include projectId and retain their original recipient and deduplication key. SLAs use the original incident timestamps and shared policy. No custom per-project deadline overrides are implemented.

| Actor | Access |
| --- | --- |
| Organization administrator | All projects, settings, repository administration, monitors and workflow actions subject to independent verification |
| Engineer member | Create, convert and investigate under existing assignment rules |
| Reviewer member | Review another person's resolution and close verified work under existing policy |
| Viewer member | Read project information and permitted lists, with existing activity restrictions |
| Nonmember | No access to private project records or counts |

All active users retain their organization role in the default workspace. Other project roles can retain the organization role or reduce it to Viewer. An organization role change that no longer matches a membership reduces it to Viewer until reviewed. Only organization administrators can administer projects. Owner is an administrator designation. Archiving removes a project from operational queries, disables monitors and disconnects repositories. Historical records remain stored. No permanent deletion or unarchive UI is provided.

## API

Use the existing bearer session and success/error envelope. All paths below are relative to /api. The header `X-Project: ultron` scopes legacy incident, assignment, SLA, monitoring and notification requests. Without it, or with `all`, lists are restricted to accessible active projects. Legacy unscoped creation uses default. Aggregate incident detail and changes resolve the parent project. Recipient filters are applied in addition to project scope. The project URL slug is authoritative on project routes. Every call checks active authentication, membership and the applicable role. The project router limits each user to 180 requests per minute per API process.

| Method and path | Input or result |
| --- | --- |
| GET /projects | Authorized project summaries including memberships, repository progress, monitor and SLA counts |
| GET /projects/people | Active user directory for administrators |
| POST /projects | Required name and slug, optional owner ID, description, icon, tags, members and preferences |
| GET /projects/:slug | Project configuration and settings history |
| PATCH /projects/:slug | Replace editable settings including the membership list and preferences. Omit slug |
| POST /projects/:slug/archive | Archive with an empty object |
| POST /integrations/github/start | projectId and existing boolean. Returns installation URL and opaque ticket |
| GET /integrations/github/callback | GitHub supplies state, code and optional installation_id |
| POST /integrations/github/choices | projectId and ticket. Returns status and repository choices |
| POST /projects/:slug/repositories | url and ticket. Returns 202 after verification and queueing |
| POST /projects/:slug/repositories/:id/:action | sync, refresh or disconnect. Reconnect through the authorization workflow |
| GET /projects/:slug/sync-jobs | Latest 50 job history entries. Current progress is on the project summary |
| GET /projects/:slug/github/issues | 25 per page. Optional page, search, repositoryId, label, state, linked=yes/no, activity=true |
| POST /projects/:slug/github/issues/:id/convert | GitHub numeric issue ID, empty object. Reuses the canonical incident |
| POST /webhooks/github | Existing raw-body HMAC verification and 256 KiB limit |

Example creation payload, with an empty team and default issue settings

```json
{
  "name": "ULTRON",
  "slug": "ultron",
  "members": [],
  "preferences": {
    "open": true, "closed": false, "automatic": true,
    "metadata": true, "closure": true, "convert": true,
    "labels": ["bug"], "severity": "auto"
  }
}
```

Members are objects with id and role. Labels use case-insensitive exact matching. Severity can be auto or the strings 1, 2 or 3 for both impact and urgency. The existing matrix computes priority.

## Synchronization and recovery

The repository record doubles as its single durable job slot. The worker claims one 100-item page at a time with a two-minute lease. It checks the generation and lease while processing. Disconnect and revocation invalidate the claim. Interrupted pages can be replayed. Completion advances the checkpoint to the start of the run. Hourly reconciliation overlaps the previous checkpoint by one minute. Retry delays start at 30 seconds, double to a 15-minute cap and honor GitHub rate headers. Five failed attempts leave the job failed. A later-page interruption shows partial progress. Correct the problem and choose **Sync now**. Denied or removed access requires a fresh authorization.

Signed issue events cover opened, edited, labeled, unlabeled, assigned, unassigned, closed and reopened. Installation and repository IDs select the workspace. Pull requests are ignored. The worker and webhook use the same normalization and incident service. Closed historical records do not generate incidents. GitHub closure never resolves, verifies or closes OpsPlus work. Existing incident evidence is preserved. For equal GitHub update timestamps the first stored issue snapshot wins. A subsequent newer update supersedes it. Repository refresh uses the numeric ID after a rename. Historical links may retain the original name.

- **No repositories** — Check repository administrator rights, selected repository access and organization approval. Retry using the existing installation. The picker checks the first 100 installations and up to 1,000 repositories per installation.
- **Waiting or denied** — Allow the GitHub tab, verify the exact callback and OAuth option, then restart within ten minutes. Closing the tab does not connect anything.
- **Queued indefinitely** — Confirm the worker is running with the App configuration, database and correct time. Review history, GitHub delivery logs and the last successful synchronization.
- **Signature failure** — Check the webhook secret and raw JSON proxy handling. Redeliver only after fixing the configuration.
- **Unavailable project** — Confirm membership, archive state and selected identifier. All Projects does not override membership.

## Migration

Existing missing project references are interpreted as default before migration. Before a production change, pause writes and workers, take a consistent encrypted MongoDB snapshot using the operator backup policy, record collection counts and indexes, and verify restoration to a separate database. Do not place credentials in command history. From apps/api run the following against the explicitly chosen database.

```powershell
node --env-file-if-exists=.env src/migrate-projects.ts
node --env-file-if-exists=.env src/migrate-projects.ts --apply
node --env-file-if-exists=.env src/migrate-projects.ts
```

The first and last commands are previews. Inspect before and remaining counts for incidents, monitors and notifications. Apply uses native updates restricted to missing projectId fields, adds default and a legacyProjectV1 marker, and validates that no eligible records remain. Running it again changes zero rows. Compare identifiers, creation times, statuses, assignments, deadlines, evidence and recipient IDs to the snapshot. Existing checks remain linked by service ID. No incident or notification is regenerated.

To reverse just the backfill while writes remain paused, run `node --env-file-if-exists=.env src/migrate-projects.ts --rollback`. This removes the reference and marker only on marked default records. It leaves project records and new work intact. Do not point an old unscoped application at data containing private projects. For full rollback restore the verified snapshot in isolation and reconcile later writes before switching traffic.

## Verification and limits

Run `npm.cmd test`, `npm.cmd run test:integration`, `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:browser` and `npm.cmd run test:projects`. Integration and browser runs require an isolated authenticated localhost MongoDB test instance and the configured MONGO_TEST_PORT. Browser runs require Chrome. The two browser suites share ports and must run sequentially.

The projects journey uses a local GitHub response fixture, a real isolated MongoDB, the API and the worker. It creates ULTRON and Evenity, imports a bug, assigns an engineer, resolves, independently verifies and closes, sends a signed Evenity issue twice, closes its GitHub record and removes repository access. Screenshots show synthetic data. No live GitHub installation or third-party repository was tested. The project summary reads active incident clocks in application memory. Load-test large organizations before production. Monitoring retains the existing globally unique endpoint and 100-service cap. GitHub permissions are read only.

### Local verification on 20 December 2026

| Check | Result |
| --- | --- |
| Original API and web unit baseline | 72 and 30 passed respectively |
| Final API and web unit suites | 72 and 32 passed respectively |
| Integration suite with isolated MongoDB 8.0.12 | 38 passed |
| ESLint, TypeScript and both production builds | Passed |
| Original Chrome journey | Passed, dashboard automated audit returned no violations |
| Synthetic project Chrome journey | Passed, including separate engineer and reviewer accounts |
| Live GitHub App installation | Not run |
| Docker outage and restore release check | Not run because Docker was unavailable |

The original integration count was not measured before implementation. The migration test used isolated synthetic records only. [View the ULTRON dashboard](screenshots/projects/dashboard.png).
