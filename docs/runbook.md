# Installation and operations runbook

[Documentation index](README.md) · [Troubleshooting](troubleshooting.md) · [Vercel guide](vercel.md)

## Choose an environment

| Purpose | Web | API | Data and worker |
| --- | --- | --- | --- |
| Local development | localhost:5173 | 127.0.0.1:4000 | Development MongoDB on 27018, worker in another terminal |
| Viewer sandbox | 127.0.0.1:5197 | 127.0.0.1:4097 | Dedicated demo namespace on the test engine, no scheduled processing |
| Automated browser tests | Harness-managed, usually localhost:5198 | Harness-managed, usually 4098 | Isolated random test namespaces, fixture-dependent worker |
| Hosted application | Same-origin web service | Public /api service | Shared persistent database and separately supervised worker |

From the root run `npm ci`, `npm run env:init`, `npm run docker:up` and `npm run dev`. Start `npm run dev:worker` separately. Keep the local environment files private. Use [setup](setup.md) for masked development account creation and [the demonstration guide](demonstration-guide.md) for a restricted viewer.

Check `GET /api/health` for the process and `GET /api/ready` for database readiness. Verify user access separately. A healthy API can coexist with a stopped worker or unapproved repository grant. Check the worker status while signed in and confirm the latest sample advances.

## Configure integrations

Use the [API example](../apps/api/.env.example) as a reference. Omit unused optional groups rather than inserting fake credentials. The [environment schema](../apps/api/src/config/env.ts) and [provider adapters](../apps/api/src/modules/auth/providers.ts) define validation. Production settings must be present in the deployed runtime. Editing a local file does not update Vercel.

| Purpose | Settings | Check |
| --- | --- | --- |
| Application | `NODE_ENV`, `CORS_ORIGIN`, `JWT_SECRET`, `MONGODB_URI`, `LOG_LEVEL` | Exact frontend origin, named database, strong independent signing secret, TLS in production |
| Standalone listener | `HOST`, `PORT` | Align local proxy and API port. The Vercel handler does not start a listener |
| Google login | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | Verified identity, signed ID token and nonce |
| GitHub login | `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, `GITHUB_OAUTH_CALLBACK_URL` | Identity and verified email only |
| GitHub App | `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_CALLBACK_URL`, `GITHUB_WEBHOOK_SECRET` | Configure API and worker consistently. Use the installation's App private key |
| Legacy hooks | `GITHUB_REPOSITORY_IDS` and `GITHUB_WEBHOOK_SECRET` | Reserve for default-workspace allowlisted repositories. Do not route the same repo through both mechanisms |
| Monitoring | `MONITOR_URLS` | Exact, comma-separated approved HTTPS destinations. Restart API and worker after changes |
| Optional mail | `MAIL_PROVIDER`, `MAIL_FROM`, `RESEND_API_KEY`, `MAIL_CAPTURE_PORT` | Keep local capture private. Basic registration does not need mail |

### Callback table

| Use | Production address |
| --- | --- |
| Google sign-in | https://opspluse.vercel.app/api/auth/google/callback |
| GitHub sign-in | https://opspluse.vercel.app/api/auth/github/callback |
| GitHub App authorization | https://opspluse.vercel.app/api/integrations/github/callback |
| Signed events | https://opspluse.vercel.app/api/webhooks/github |

Configure exact addresses with each provider. For another domain substitute the approved HTTPS origin. Local consent needs matching development callbacks and a browser on the same origin as the proxied API. Do not reuse the GitHub App authorization client for GitHub sign-in. See [OAuth](oauth.md) and [repository installation](projects.md#operator-setup).

### GitHub installation checklist

1. Grant Metadata read and Issues read for importing. For publishing, grant Issues read and write and approve the installation update. Select the required repositories.
2. Enable signed JSON webhook deliveries for Issues, Issue comment and Repository events. Review installation changes. Check the event destination separately from the browser callback.
3. Link one approved test repository. Confirm the catalogue, import counts, worker heartbeat and last success. Check delivery status in GitHub for incoming updates.
4. If authorized, publish one synthetic incident. Check that exactly one issue appears and private work notes are absent. Edit a public field, inspect the updated incident, then test a public comment. Verify that an external close leaves independent verification intact.
5. Before upgrading existing links, back up data and read the [migration and rollback procedure](github-bridge.md#operator-procedure). Start with the read-only inventory command `node apps/api/dist/migrate-github.js` after building. Resolve identity conflicts before any approved backfill.

## Deploy and maintain

Import the repository root on Vercel with the checked-in [services configuration](../vercel.json). Leave top-level framework and build overrides unset. Vite should call relative `/api` paths. The API deploys its dedicated ESM handler. The API does not start monitoring on invocation.

On a separate, persistent Node host install from the same commit with `npm ci` and `npm run build -w @opsplus/api`. Start `npm run worker:start` with a supervisor, using the correct database and integration settings. Verify heartbeat freshness and observe a scheduled sample. Inspect job age, retry state, last synchronization, ambiguous creations and unresolved conflicts. A stale heartbeat after five minutes warrants investigation.

Keep development, preview, test and production data separate. For a rollback pause outbound work, record unresolved operation IDs and restore compatible API, web and worker versions. Retain additive fields and pending jobs. Review any remote writes that already happened. Never reset a database to troubleshoot a deployment. See the [isolated restore drill](operations/backup-restore.md).

## Verify a release

Use the isolated test database. Run browser journeys one at a time. Start with a clean checkout and the supported Node version.

```sh
npm ci
npm run env:init
npm run docker:test:up
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run build
npm run test:vercel -w @opsplus/api
npm run test:browser
npm run test:team
npm run test:projects
node apps/web/e2e/workspace.mjs --bridge
node apps/web/e2e/workspace.mjs --oauth --release
node apps/web/e2e/legal.mjs
```

The browser harnesses use local Chrome, and some regenerate screenshots. Review changed files before publishing. The separate `test:release` drill restarts the isolated test engine and is unsuitable while others depend on that instance.

### Walkthrough verification

The documentation refresh passed 114 API unit tests, 53 frontend tests and 62 database integration tests. TypeScript, lint, production builds, the Node 26 ESM handler smoke test, the general incident workflow, projects, GitHub publication, both OAuth fixture journeys and the legal-page checks passed. The legal checks covered light and dark themes and widths from 320 to 1440. Login and registration fit 390 × 844 and 1440 × 900 in the tested browser. The embedded tour loaded at 1920 × 1080 and the Monitoring chapter sought to 2:40 in Chrome.

These results describe local runs. The application uses simulated provider responses during automated checks. Validate live consent, actual GitHub deliveries, production secrets, database permissions and supervisor restart behaviour separately. The Code0 reports and phase records describe earlier test counts and scope.

