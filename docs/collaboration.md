# OpsPlus collaboration implementation and verification

## Try the local preview

1. Visit [Sign in](http://127.0.0.1:5280/login), choose Create Account and use a synthetic address such as owner@example.test. Enter a name and matching passwords of at least 12 characters.
2. Write a private security question and answer, then save the recovery key shown after signup in your password manager. Sign in immediately. No email confirmation or mail service is required.
3. Create an organisation. Follow setup to add a project, skip GitHub in this isolated preview and invite a second address. Finish setup. For subsequent projects use **Projects > New Project**. In a GitHub-enabled environment paste one repository URL per line in **GitHub**, authorise the installation and select the matching repositories. Repeat for each independent project. See [project setup and issue rules](projects.md).
4. Open the invitation in a separate browser profile. Use the private link, register with the invited address, sign in and accept. Existing users sign in directly and accept. No additional organisation is required. Use Team to review invitations, filter members and edit access. Invite the same collaborator to another organisation to try the switcher.
5. Open **My profile** to change your password or replace the security question. Both require your current password. Existing users should set up a question before signing out. Changing the question also generates a new key.
6. For **Forgot password**, enter your email and saved recovery key. Answer the displayed question and choose a new password. Save the replacement key. The old key and existing sessions stop working. With no mail service, losing your key or answer while signed out prevents self-service recovery.

The preview uses a dedicated opsplus_test_team_preview database and an ephemeral signing secret. To restart, use the repository's test MongoDB credentials with the isolated local instance (MONGO_TEST_PORT=27964 on this machine), then run npm run build and npm run preview:team. The launcher starts the API on 4180, web on 5280 and capture on 8025. Keep all three on loopback. It disables real GitHub credentials. The inbox is shared by local users, holds 100 messages in memory and clears on restart. Use only test accounts.

## Access model

| Role | Scope |
| --- | --- |
| Owner | All organisation projects, administration, appointing admins, password-confirmed transfer and archive |
| Organisation admin | All projects, settings and ordinary members |
| Member | Explicit project grants only |
| Project admin | Assigned project administration and ordinary project grants |
| Engineer | Incident work and resolution within granted projects |
| Reviewer | Independent review within granted projects |
| Viewer | Read access within granted projects |

Public accounts start with no workspace access. A signed-in user can own one organisation and hold different roles elsewhere. Membership is checked on scoped requests. The browser partitions queries by account, organisation, grants and project and refreshes the directory periodically. A removed member may briefly see previously rendered data until refresh. The API checks fresh permissions on the next request.

Project identifiers include the organisation slug so two teams can use the same local project name. Incidents, SLA calculations, monitors, GitHub issues and notifications follow project boundaries. GitHub installation ownership is reserved to one organisation. Signed issue events route through the matching repository and installation. Connect a separate installation for another organisation. Existing incident history survives membership changes.

Organisation changes use version checks. Concurrent acceptance can grant membership only once. Invite links do not authenticate users. Invitation and email recovery tokens use 32 random bytes and server-side SHA-256 digests with expiry. Passwords use the existing scrypt implementation. Reset and change invalidate prior sessions. See the [API reference](api-reference.md#accounts-and-organisation-workspaces).

## Email configuration

Mail defaults to disabled. New accounts can register and recover without mail. Without delivery, share the private invitation link shown once in Team directly with the intended recipient. Users without a previously verified address must have that link to join. Registration alone never proves mailbox ownership. The [local test inbox](http://127.0.0.1:8025/inbox) is available in the capture preview. Set CORS_ORIGIN to the trusted web origin without a trailing slash. For standalone development set MAIL_PROVIDER=capture and run npm run mail:capture with the same MAIL_CAPTURE_PORT as the API. Production rejects capture. For [Resend](https://resend.com/docs/api-reference/emails/send-email), configure MAIL_PROVIDER=resend, MAIL_FROM with an authorised sender address and RESEND_API_KEY in the API secret store. Use HTTPS for the public origin. Test mode rejects live Resend.

Reset links for older verified or legacy accounts expire after RESET_MINUTES (30 by default). Invitations expire after INVITATION_MINUTES (10080 by default). Never publish recovery keys, answers or invitation URLs. A new invitation invalidates the old link. Use the security question flow for new accounts. The answer is salted and hashed with scrypt. The random recovery key is stored as a digest and replaced after every successful recovery.

## Legacy data and rollback

Existing accounts retain their original roles and project controls in the reserved legacy workspace. The migration records a membership snapshot and tags eligible records in place. Existing IDs stay unchanged. The snapshot does not convert legacy access management to the new Team controls.

With an isolated copy and the API environment loaded, set LEGACY_OWNER_EMAIL to an active existing administrator and run node apps/api/src/migrate-organisations.ts from the repository root for a read-only count report. Review ownership and eligible counts, back up the database and rehearse restore before any approved migration. The explicit --apply mode backfills missing markers. --rollback removes only markers written by this migration and retains the legacy snapshot. Recheck counts after each step. Writes span multiple collections, so schedule a maintenance window and retain backups. Only synthetic integration fixtures exercised these modes here.

## Original collaboration release verification results

| Check | Before | After |
| --- | --- | --- |
| API unit tests | 72 passed | 72 passed |
| Web tests | 32 passed | 34 passed |
| MongoDB integration | 38 passed | 44 passed |
| Lint, type checking and builds | Passed | Passed |
| Existing dashboard and projects Chrome journeys | Passed | Passed |
| Collaboration Chrome journey | New | Passed |

Run npm run lint, npm run typecheck, npm test, npm run test:integration and npm run build. Run npm run test:browser, npm run test:projects and npm run test:team sequentially with isolated MongoDB. The new Chrome test uses a separate inbox and database. The tests cover both invitation paths, sign-in, onboarding, role changes, workspace selection, recovery, replay and expiry, access removal, synthetic migration and a signed simulated GitHub issue through assignment, resolution, separate review and closure. Early runs exposed outdated test fixtures and timing assumptions around navigation and the multi-workspace chooser. The updated journeys passed.

Chrome measured the same login card before and after at 1440 by 960 (460 by 452.67 pixels) and 390 by 844 (366 by 409.77 pixels). The new links sit below the original form. Compare [desktop before](screenshots/collaboration/before-1440.png) and [after](screenshots/collaboration/after-1440.png), [mobile before](screenshots/collaboration/before-390.png) and [after](screenshots/collaboration/after-390.png). Registration and Team were checked for overflow at widths 320, 390, 768, 1024 and 1440. Registration also passed at 1680. Automated axe scans reported zero violations on those two screens. These checks do not establish full accessibility conformance.

[Registration](screenshots/collaboration/register-1440.png) · [Onboarding](screenshots/collaboration/onboarding.png) · [Team](screenshots/collaboration/team.png) · [Invitation](screenshots/collaboration/invitation.png) · [Chooser](screenshots/collaboration/chooser.png) · [All screenshots](screenshots/collaboration/)

## Remaining limits

No external email, live GitHub installation, production migration or deployment was attempted. Docker was unavailable for the full outage and restore release drill. The preview uses a standalone isolated MongoDB. Memberships, recent activity and invitations share one versioned organisation document. Large teams need capacity testing and eventual separation of those collections. Activity is bounded. Automated coverage samples key workflows and viewport sizes. Live provider delivery, full manual accessibility testing and production load remain unverified.


## Files changed in this iteration

### Created

- `apps/api/src/migrate-organisations.ts`
- `apps/api/src/modules/auth/accounts.ts`
- `apps/api/src/modules/auth/mail.ts`
- `apps/api/src/modules/organisations.ts`
- `apps/api/src/modules/tenancy.ts`
- `apps/api/tests/integration/collaboration.test.ts`
- `apps/web/e2e/collaboration.mjs`
- `apps/web/src/pages/Identity.tsx`
- `apps/web/src/pages/OrganisationGate.tsx`
- `apps/web/src/pages/Team.tsx`
- `apps/web/src/styles/collaboration.css`
- `apps/web/src/tests/collaboration.test.tsx`
- `docs/collaboration.md`
- `docs/screenshots/collaboration/accept.png`
- `docs/screenshots/collaboration/account.png`
- `docs/screenshots/collaboration/after-1440.png`
- `docs/screenshots/collaboration/after-390.png`
- `docs/screenshots/collaboration/before-1440.png`
- `docs/screenshots/collaboration/before-390.png`
- `docs/screenshots/collaboration/chooser.png`
- `docs/screenshots/collaboration/invitation.png`
- `docs/screenshots/collaboration/invitations.png`
- `docs/screenshots/collaboration/invite.png`
- `docs/screenshots/collaboration/onboarding.png`
- `docs/screenshots/collaboration/organisation.png`
- `docs/screenshots/collaboration/project-members.png`
- `docs/screenshots/collaboration/recovery.png`
- `docs/screenshots/collaboration/register-1024.png`
- `docs/screenshots/collaboration/register-1440.png`
- `docs/screenshots/collaboration/register-1680.png`
- `docs/screenshots/collaboration/register-320.png`
- `docs/screenshots/collaboration/register-390.png`
- `docs/screenshots/collaboration/register-768.png`
- `docs/screenshots/collaboration/reset.png`
- `docs/screenshots/collaboration/roles.png`
- `docs/screenshots/collaboration/switched.png`
- `docs/screenshots/collaboration/switcher.png`
- `docs/screenshots/collaboration/team-1024.png`
- `docs/screenshots/collaboration/team-1440.png`
- `docs/screenshots/collaboration/team-320.png`
- `docs/screenshots/collaboration/team-390.png`
- `docs/screenshots/collaboration/team-768.png`
- `docs/screenshots/collaboration/team.png`
- `docs/screenshots/collaboration/verify.png`
- `scripts/mail-capture.mjs`
- `scripts/team-preview.mjs`

### Modified

- `README.md`
- `apps/api/.env.example`
- `apps/api/src/config/env.ts`
- `apps/api/src/modules/auth/auth.ts`
- `apps/api/src/modules/auth/user.ts`
- `apps/api/src/modules/github/app.ts`
- `apps/api/src/modules/github/issues.ts`
- `apps/api/src/modules/github/sync.ts`
- `apps/api/src/modules/incidents/model.ts`
- `apps/api/src/modules/incidents/service.ts`
- `apps/api/src/modules/monitoring/engine.ts`
- `apps/api/src/modules/monitoring/routes.ts`
- `apps/api/src/modules/phase2.ts`
- `apps/api/src/modules/projects.ts`
- `apps/web/src/App.tsx`
- `apps/web/src/landing/Landing.tsx`
- `apps/web/src/pages/Create.tsx`
- `apps/web/src/pages/Login.tsx`
- `apps/web/src/pages/Projects.tsx`
- `apps/web/src/pages/Reliability.tsx`
- `apps/web/src/pages/Shell.tsx`
- `apps/web/src/services/workspace.ts`
- `apps/web/src/tests/workspace.test.tsx`
- `docs/api-reference.md`
- `docs/projects.md`
- `package.json`
