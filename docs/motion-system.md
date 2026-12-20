# Motion system

The visual field draws on resize and fades in once. Press feedback takes 100 ms. Navigation and row feedback use 140 ms, confirmation and modal entry use 190 ms, and the drawer translates in over 240 ms. The timing family is defined in workspace.css. Dismissal is immediate so keyboard and pointer input can interrupt the entrance. CSS reduced motion removes transitions and animations.

Charts render authoritative values without interpolation. Confirmed status changes replace the badge and display a dismissible toast. The review prioritized keyboard interruption, stable row placement and avoiding motion on each table fetch. Sidebar labels reappear with a short entrance. The content grid switches widths immediately to avoid continuous layout work.

## Opening OpsPlus

On a fresh document load, the original logo sits inside a lazy-loaded CSS 3D scene. SVG paths connect the orbiting nodes. The glass panes use perspective and depth transforms, so the scene works with WebGL disabled. Skip animation dismisses the scene immediately. Reduced motion uses a static treatment.

The app loads alongside the scene. The normal entrance lasts at least 760 ms and fades for 220 ms when the initial route and visual assets are ready. After 4.8 seconds the startup layer yields to the route even if loading continues. This transition says nothing about API health. Signing in and switching projects within the same document do not replay the intro.

## Waiting for work

Section placeholders wait 140 ms before appearing. Slow sections add context after 3.5 seconds. A stalled route offers a reload after 10 seconds. Cached refreshes use a small activity indicator after 220 ms. Keep existing content during transient failures and remove inaccessible workspace data from view on permission errors. Use local button feedback for mutations so users can still see their input. Report repository sync counts only when supplied by the operation.

## Browser evidence

Watch the [recording with an intentionally delayed route](screenshots/loading/startup.webm). Compare the [opening](screenshots/loading/startup.png), [desktop](screenshots/loading/core-1440.png), [mobile](screenshots/loading/core-390.png), [slow route](screenshots/loading/slow-route.png), [sign-in](screenshots/loading/login.png) and [dashboard loading state](screenshots/loading/dashboard-loading.png). Dashboard responses in this capture are simulated.

| Local headless Chrome route | Startup visible | Median animation frame interval |
| --- | ---: | ---: |
| /login | 1,076 ms | 14 ms |
| / | 1,056 ms | 21 ms |

The separate landing journey recorded a largest contentful paint of 1,428 ms and zero layout shifts. These are single local samples. Frame callbacks do not measure GPU presentation or predict performance on physical phones.

Build the web workspace, then run `npm run test:loading -w @opsplus/web` from the repository root with Chrome installed and port 5398 available. The test refreshes screenshots. Set `RECORD_SPLASH=1` with Playwright FFmpeg installed to also regenerate the recording.

## Implementation map

Under `apps/web`, the changes cover the following files.

- Startup and routes — `src/main.tsx`, `src/App.tsx`, `src/landing/Landing.tsx`
- Shared components — `src/components/ui/Loading.tsx`, `OperationalCore.tsx`, `Kit.tsx` and `src/styles/loading.css`
- Data handling — `src/services/workspace.ts`
- Screens in `src/pages` — Create, Dashboard, Detail, Explorer, Identity, Login, OrganisationGate, Projects, Reliability, Shell and Team (TSX)
- Verification — `package.json`, `src/tests/loading.test.tsx`, `e2e/loading.mjs`, `e2e/landing.mjs` and `e2e/projects.mjs`
