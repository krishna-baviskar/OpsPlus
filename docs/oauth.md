# Google and GitHub sign-in for OpsPlus

## Status and setup

Local implementation. No deployment, provider-console changes, live consent or production migration took place. All six names below were present in the saved API environment, and both provider adapters accepted their configuration. Presence does not establish that a provider will accept the credentials. The full local API configuration check separately rejected GITHUB_APP_PRIVATE_KEY. Fix the existing repository App configuration before starting this local stack. Keep the existing validator and MongoDB TLS checks in place. Check the repository App instructions in [GitHub integration](github-integration.md). Do not use a sign-in client secret for that key.

| Provider | Server-side variables | Exact production redirect | Requested scopes |
| --- | --- | --- | --- |
| Google | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL | https://opspluse.vercel.app/api/auth/google/callback | openid email profile |
| GitHub OAuth App | GITHUB_OAUTH_CLIENT_ID, GITHUB_OAUTH_CLIENT_SECRET, GITHUB_OAUTH_CALLBACK_URL | https://opspluse.vercel.app/api/auth/github/callback | read:user user:email |

Keep these variables on the API. Do not prefix them with VITE_. Read them through the existing environment parser. For each provider the adapter verifies completeness, the exact callback path, transport and approved origin. An invalid optional provider leaves password authentication and the other provider available. GitHub login rejects reuse of the repository App client ID or secret. The repository App retains its installation credentials, callback at /api/integrations/github/callback, repository grants, webhooks and worker. Linking or disconnecting a login does not change installations.

### Local and production verification

1. For local provider consent use a separate development environment and register the exact additional callbacks with the providers first. For a web server at http://localhost:5173 use http://localhost:5173/api/auth/google/callback and http://localhost:5173/api/auth/github/callback with the Vite /api proxy and matching CORS_ORIGIN. Use a development GitHub OAuth App if the existing registration only accepts the production callback. An authorization started locally cannot finish using the production browser cookie. Keep production credentials and callback registrations intact.
2. For Vercel, confirm the six names above in the Production API service and the normal CORS_ORIGIN, JWT_SECRET, MongoDB and repository App settings. Use the same public origin for web and API. Production callbacks require HTTPS. Existing /api routing already covers the new endpoints. Ensure server and access logs redact query strings on callback requests. Do not cache OAuth responses.
3. Before rollout, check existing user records for conflicting google.subject or github.subject fields and back up the database. The existing user model initializer adds sparse unique indexes on these fields. Existing password records require no backfill. The first authorization initializes TTL indexes for oauthFlows and oauthLimits. The database role needs index creation access. Expiry is checked in queries even before MongoDB removes expired records. No worker or provider call is required by readiness.
4. After approval, deploy the web and API together. Check /api/health, /api/ready and /api/auth/providers. Confirm password login, then use the buttons at /login or /register on the deployed site. Start with a dedicated account, approve consent directly in the provider UI, check the returned workspace and reload. Repeat from a private invitation. Verify membership with the inviting administrator. Review Profile → Connected Accounts and confirm repository access is unchanged. No password, token or authorization code should be sent to support.
5. If rolling back, preserve user fields and indexes. Social-only accounts need a usable alternative sign-in method before removing OAuth support. Do not delete users or issue temporary passwords.

## Architecture and API

The original login used scrypt password checks, a 15-minute signed OpsPlus bearer, an HttpOnly session cookie selected by a tab-local session ID, directory lookup and organisation routing. Both new providers call the same session issuer, including active-user and token-version checks. Passwordless users have no generated password. Password login uses the existing dummy hash path and rejects missing credentials.

| Route relative to /api/auth | Behaviour |
| --- | --- |
| GET /providers | Boolean availability only |
| GET /google or /github | Direct authorization redirect |
| POST /google or /github | UI start, optionally carrying a private invitation in the body |
| GET /google/callback or /github/callback | Verify state, exchange code, validate identity and redirect to a fixed local route |
| POST /oauth/exchange | Consume the short-lived browser-bound result and issue a normal session, offer proof-based linking or finish an authenticated link |
| GET /connected-accounts | Current user's method status, identity, timestamps and pending confirmation |
| POST /accounts/{provider}/link | Start linking from an authenticated profile |
| POST /accounts/confirm | Explicit confirmation after signing into an existing account |
| POST /accounts/{provider}/unlink | Confirm removal and invalidate sessions |
| POST /accounts/password | Establish the first password, then require a fresh login |

The authorization state and cookie use independent random values. MongoDB stores their digests alongside a ten-minute context, provider, intent, nonce and PKCE verifier. OAuth code exchange uses the same redirect URI and S256 PKCE. State consumption is atomic. A successful callback creates a separate 90-second result. Its browser URL contains a random one-use selector requiring a separate HttpOnly browser cookie. The frontend replaces that URL and exchanges the selector once. No bearer, provider token or invitation is placed in the redirect. Cookies are Secure and host-bound in production. OAuth initiation, callback and exchange share a database-backed per-IP budget. Proxies sharing an IP can share the limit. Check observed client attribution before changing proxy trust.

Google ID tokens are verified with jose and the Google signing keys, including issuer, audience, authorized party, time, signature, nonce, stable subject and verified email. GitHub uses the temporary token for the authenticated user and email endpoints, preferring a verified primary address and otherwise a verified address. The numeric GitHub ID is the stable key. Neither adapter persists provider tokens. See [Google OpenID Connect](https://developers.google.com/identity/openid-connect) and [GitHub OAuth authorization](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps).

A new identity creates one self-service VIEWER with verified email and a provider subdocument. The unique email index and provider indexes resolve concurrent inserts. A returning identity retains the OpsPlus ID, customized profile, organisation memberships and project roles. The normal directory selects an eligible workspace or presents onboarding, invitations or a chooser. Sign-in alone grants no project role.

An email collision creates a ten-minute pending offer bound to the existing account, version and browser. Sign in through the existing method and explicitly confirm under Connected Accounts. Direct profile linking requires a matching verified email and checks the initiating account and version again at completion. Sensitive changes require authentication within five minutes. Sign out and sign in again if needed. Atomic unlink checks for a password or another configured identity, then increments the token version. Setting the first password also invalidates sessions. Use the existing Password and Recovery sections thereafter.

Invitation starts bind the token digest to the authorization. The browser keeps the invitation in tab storage across the external redirect. The API verifies pending status, expiry and exact email before account creation. Membership still uses the existing invitation acceptance endpoint, including inviter, project and organisation checks and optimistic concurrency. A failed join leaves the invitation page available for review. Account registration and membership acceptance are separate writes.

## Troubleshooting and recovery

- A cancelled, unbound, expired or replayed response needs a fresh sign-in attempt. Keep the same tab and allow first-party cookies. Simultaneous authorizations use different cookie names. An invalid callback cannot select an external destination.
- Check the provider availability response, approved origin, exact redirect and client pairing if authorization fails. Provider outages and invalid grants do not change readiness. Retry from the login page. Use password access if already configured. A GitHub public email is unnecessary when the email endpoint supplies a verified one.
- For identity conflicts or a disabled account, use the original method and review ownership. A linked identity cannot be reassigned by matching an email. For a mismatched or revoked invitation, use the invited identity or ask an administrator to reissue the invitation.
- For a database or signing failure, restore service and restart authorization. A successfully persisted account can survive a later session failure. Its stable identity is reused on retry. Login timestamps are updated only after session preparation succeeds. No cross-system transaction guarantees browser receipt.
- Follow request IDs and the OAuth correlation ID in structured API logs for state, code exchange, identity, account, persistence and session stages. Stage timings are cumulative milliseconds. Failure categories are sanitized. Successful operations also use the existing bounded security history. Invitation acceptance uses the organisation audit. Failures before identifying a user belong in request logs. Do not log callback query parameters, raw provider responses, codes, credentials or cookies.

## Changed files and test procedure

API changes cover src/app.ts, src/config/env.ts, src/modules/phase2.ts and src/modules/auth/{auth,password,user}.ts. New modules are src/modules/auth/{oauth,providers}.ts. The API example environment has blank sign-in placeholders. New API tests are tests/unit/oauth.test.ts and tests/integration/oauth.test.ts.

Web changes cover src/pages/{Login,Identity,Team}.tsx, src/components/ui/SettingsNav.tsx, src/tests/{loading,workspace}.test.tsx and e2e/workspace.mjs. New files are src/pages/Social.tsx, src/styles/social.css and e2e/{fixture-oauth,oauth}.mjs. The test-only preload runs solely under the isolated browser harness with fixture credentials.

Run npm test, npm run test:integration, npm run typecheck, npm run lint, npm run build and npm run test:vercel -w @opsplus/api. Use the isolated MongoDB test fixture for database and browser tests. Run node apps/web/e2e/workspace.mjs --oauth --release after building. Also run npm run test:browser, npm run test:team, npm run test:projects and node apps/web/e2e/workspace.mjs --bridge separately.

Local captures show [desktop login](screenshots/oauth/login-1440.png), [mobile login](screenshots/oauth/login-390.png), [desktop registration](screenshots/oauth/register-1440.png), [mobile registration](screenshots/oauth/register-390.png) and [Connected Accounts](screenshots/oauth/connected.png).


### Verification record

The final local run passed 114 API unit tests, 62 database integration tests and 48 frontend tests. TypeScript, ESLint, production builds and the Node 26 Vercel ESM smoke test passed. Browser checks passed for both simulated providers with real browser redirects, account linking, sign-in and reload. The existing general, collaboration, projects and GitHub issue publication fixture journeys passed. No overflow was measured on the captured 1440 × 900 and 390 × 844 login and registration pages.

New coverage includes verified and unverified email, issuer, audience, authorized party, nonce, expiration, signature, PKCE, invalid grants, provider outages, cancellation, replay, cross-tab isolation, concurrent callbacks, disabled accounts, link conflicts, last-method protection, invitation acceptance and rejection, first password setup, failed database operations, signing failure and recovery, and authorization state across independent app instances. The tests use local provider contracts. They cannot verify remote credentials, real account consent, production cookies, Vercel environment presence or provider-specific deployment policies. The invitation and new-account paths were verified at the API level. The release browser journey used an existing password account. The only production change requested for this implementation is preparation for later approval. No deployment has been performed.
