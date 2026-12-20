# OpsPlus public landing page

## Preview and scope

Run `npm run dev:web` and open [the public root](http://localhost:5173/). The simulations run without API credentials or a database. Sign In opens the existing login page. An authenticated in-memory session gets Open Workspace. Refreshing still follows the existing session rules. Real login requires a running API and database.

The public page uses the existing OpsPlus mark, theme preference, glass surfaces, typography, icon library and motion timing. No new package, backend change, deployment change, user provisioning or authentication exception was introduced. The design skills named in the brief were unavailable. Local design and motion guidance and actual workspace components informed the implementation.

## Interactive journey

Start at the command center, advance a checkout outage and compare the two working environments. Inspect incident states or traverse valid edges. Repeat a GitHub delivery, change impact and urgency, interrupt a worker and advance two SLA clocks. Submit a fix, reject it with a reason, resubmit and verify it as a different simulated person. The technical exercises cover conflicting edits, draft recovery, notifications, authorization and eight architecture paths. Seven guided scenarios have independent playback.

The exercises use local state and reset on reload. Each exercise is independent. Editing a simulated issue does not change the incident or inbox fixtures elsewhere. The browser-safe policy module supplies the transition graph and priority calculation. SLA times are a presentation copy of the monitoring policy. Keep them synchronized when policy changes. Mock checks, permissions, conflicts and delivery receipts illustrate outcomes without sending requests or implementing real security controls.

The original captioned video is linked with seven chapter offsets from the [demonstration guide](demonstration-guide.md). The gallery includes eight phase-06 images. Both show a previous interface and synthetic test records. Public resource links use the published revision identified in [release verification](release-verification.md). The repository and nine pinned document URLs returned HTTP 200 on a read-only check. The newer local release report is summarized on the page without exposing unpublished documents.

## Files for this change

| Path | Purpose |
| --- | --- |
| `apps/web/src/App.tsx` | Lazy public root, session-aware action |
| `apps/web/index.html`, `apps/web/public/opsplus.svg` | OpsPlus favicon |
| `apps/web/src/landing/Landing.tsx` | Navigation, command center, comparison, feature explorer, deferred groups and closing actions |
| `apps/web/src/landing/engine.tsx` | Playback, viewport observation, clocks, selectors, flows and charts |
| `apps/web/src/landing/Intake.tsx` | Lifecycle, source pipeline, issue editor and matrix |
| `apps/web/src/landing/Reliability.tsx` | Monitoring, SLA and worker simulations |
| `apps/web/src/landing/Investigation.tsx` | Roles, workbench, verification, concurrency and inbox |
| `apps/web/src/landing/Systems.tsx` | Architecture, safeguards, dashboard scenarios, use cases and test results |
| `apps/web/src/landing/Resources.tsx` | Video, screenshots, guides, FAQ and footer |
| `apps/web/src/landing/landing.css` | Responsive layouts, motion and reduced-motion alternatives |
| `apps/web/src/tests/landing.test.tsx` | 11 new React tests |
| `apps/web/e2e/landing.mjs` | Production Chrome journey, axe checks and screenshots |
| `docs/landing-page.md`, `docs/screenshots/landing/*.png` | This report and the captures linked below |

Existing dashboard, login, test and API edits in the working tree predate this landing-page change.

## Local verification

| Check | Result |
| --- | --- |
| API unit tests | 72 passed |
| React tests | 30 passed across four files, including 11 new tests |
| Isolated MongoDB integration tests | 32 passed |
| Total | 134 passed |
| Repository lint and both TypeScript checks | Passed |
| API and web production builds | Passed |
| Public Chrome journey | Passed with no recorded console errors, page errors, API calls, non-GET requests or missing internal anchors |
| Responsive checks | No document overflow at 320, 390, 768, 1024 or 1440 CSS pixels |
| Accessibility | Zero axe WCAG 2.0 and 2.1 A/AA violations at 1440 and 390 pixels in the default state. Checked Escape on mobile navigation, Enter on the FAQ and reduced-motion suppression of the SVG trace. |

Run `npm run build` followed by `node apps/web/e2e/landing.mjs` from the repository root with Chrome installed. The test uses a temporary loopback preview on port 5296. It loads the gallery images, starts and pauses the real recording, exercises examples, checks the protected dashboard redirect and saves the screenshots. The Node test environment warned that localStorage was unavailable. The theme fallback kept the tests operational.

The earlier release report recorded 122 tests on rerun, including 18 React tests. Its first integration run timed out on the login rate-limit case and all 32 passed on rerun. The historical 86.84% API line coverage was not remeasured. This workspace already had 19 React tests before the landing-page work.

### Browser compatibility caveat

The unchanged `npm run test:browser` journey timed out waiting for Welcome back at the root. The public page now occupies that route. A temporary run starting at `/login` exposed another stale assumption that only one combobox exists. The workspace dashboard also has an activity-period selector. A separate local copy starting at `/login` and targeting the Incident search combobox by accessible name passed the authenticated Chrome journey, including the draft conflict and mobile checks. The original test file remains unchanged and its command still needs those compatibility updates. No hosted CI result or deployment is claimed.

### Performance and limits

One local production-preview Chrome run at 1440 × 960 with reduced motion observed a load event around 105 ms, largest contentful paint at 1,080 ms and cumulative observed non-input layout shift entries totaling 0.0097 before resizing. These values are single local observations, not field measurements. The landing route JavaScript was 21.84 kB before gzip and 8.06 kB compressed, excluding shared chunks and deferred modules. The dashboard bundle remained separately split. The video uses native controls and no preload. Motion timers pause when their examples leave the viewport.

Automated accessibility checks do not cover every state, screen reader, device or browser. Production services, real webhook delivery, worker supervision and production performance were outside this local verification. The public walkthrough does not grant a sandbox account.

## Browser captures

[Desktop hero](screenshots/landing/hero-1440.png) · [Mobile hero](screenshots/landing/hero-390.png) · [Lifecycle](screenshots/landing/lifecycle.png) · [GitHub](screenshots/landing/github.png) · [Monitoring](screenshots/landing/monitor.png) · [SLA](screenshots/landing/sla.png) · [Investigation](screenshots/landing/investigation.png) · [Verification](screenshots/landing/verification.png) · [Architecture](screenshots/landing/architecture.png) · [Dashboard showcase](screenshots/landing/showcase.png) · [Closing actions](screenshots/landing/final.png)
