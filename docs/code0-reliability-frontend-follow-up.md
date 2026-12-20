# Reliability and frontend review follow-up

The baseline was 117 passing tests and 86.09% API line coverage. The supplied prompts identify Activities 3 and 4. This record documents Codex's source review, implementation and local tests. No original Code0 responses or screenshots for these reviews were supplied.

## Findings and changes

| Area | Before | After and evidence |
| --- | --- | --- |
| Incident draft | A version conflict triggered a detail refresh. A 503 then replaced the detail page, unmounted the editor and destroyed its uncontrolled fields. | Detail.tsx retains cached incident data and keeps the editor mounted, displays the refresh error, and blocks saving while stale. Retry must succeed, then the user must accept the latest version and submit explicitly. The regression checks that the note stays visible, that nothing resubmits automatically and that the second POST uses the fresh version and original text. |
| Worker crash recovery | Integration tests simulated restart with another engine instance. | worker-crash.test.ts forks controlled worker processes against a disposable namespace. It terminates one immediately after committing pending and another after appending activity but before acknowledging. A third process drains the same sample. The test checks sample identity, one history row, one activity entry, one version increment and final acknowledgement. |
| Worker backoff | The retry policy was embedded in the process entry point and not tested deterministically. | monitoring.worker.ts uses retry-loop.ts with the same backoff formula. retry-loop.test.ts verifies six randomized delays using a fixed 499 ms jitter, a 30 s base cap, reset after success and no extra cycle when sleep is aborted. It needs no real-time sleeps. |
| Assignment race | Concurrent requests could be serialized before reading. | incidents.test.ts blocks both HTTP requests after their actual MongoDB reads and confirms both saw version zero. Exactly one wins. The audit row and persisted assignment match the winner, and the version increments once. |
| Keyboard search | Selection could point outside the refreshed list after results shrank. | Shell.tsx derives a valid active index from the current results. The React regression selects the third item, shrinks the list, then verifies focus, active descendant and Enter navigation. |
| Query invalidation | Marking a notification read invalidated every workspace query for the current user. | Reliability.tsx invalidates notification data and the unread count for read actions. A React test verifies that incident cache entries remain valid. Incident writes retain the broader invalidation to keep summary, SLA and notification dependencies current. A conflict refresh targets the incident detail query. |
| Additional cases | Cooldown, replay identity and reopening had partial assertions. | monitoring.test.ts checks rejection at the strict 30 s boundary and acceptance 1 ms later, exact notification identity after replay, SLA event uniqueness, and foreign bulk-read isolation. incidents.test.ts checks persisted resolution history after real reopening and a second resolution. |

## Reproduction and verification

The new draft test initially hit a JSDOM limitation because native dialog methods were absent. With a test-local dialog shim installed, the original production code failed because the note disappeared after the 503. The corrected implementation passed the same regression. During process test development, Node IPC returned a second undefined argument alongside the checkpoint string. Reading the message element resolved that fixture assertion. The application was unchanged by this fixture correction.

With the existing isolated MongoDB service running, execute these commands from the repository root.

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:integration
npm.cmd run test:coverage
npm.cmd run build
npm.cmd run test:browser
```

Final automated results were 72 API unit, 18 React and 32 MongoDB integration tests. All **122 passed**, with no failures or skips in the final suites. The coverage rerun passed 104 API tests. API coverage measured 85.68% statements, 80.17% branches, 80.83% functions and 86.84% lines within the configured module scope. Both production builds, lint and type checking passed. The existing Chrome journey passed against isolated MongoDB without invoking the outage option.

## Remaining scope

The child fixture runs the production monitoring engine with controlled probe results and explicit barriers. It exercises abrupt process termination and replacement, while the backoff test exercises the separate production loop. Production supervisor restart behavior, live checks, timing under load and OS signal differences outside this environment remain unverified. No production refetch timing or performance metric was inferred from the tests.

