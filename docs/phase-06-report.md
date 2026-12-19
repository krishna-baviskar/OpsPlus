# OpsPlus 1.0.0-rc.1 release report

**Assessment readiness — BLOCKED.** The local walkthrough and evidence are available. The required genuine CodeZero activities, publication of the candidate and independent applicant explanation are pending.

**Production readiness — BLOCKED.** Independent security and dependency reviews, authorized hosting, approved monitoring and external delivery validation remain outstanding. See the [eight release gates](release-blockers.md).

## Baseline and Git

The [baseline](phase-06-baseline.md) was the clean Phase 5 branch at 1b4a03f. Local candidate a196241ad624e67821b40ae7c0ca56c05651157e on feature/phase-06-final-release left a clean tree. The following report commit can be identified with `git log -1 -- docs/phase-06-report.md`. Versioning is local, with no release tag. GitHub's public API confirmed [main](https://github.com/krishna-baviskar/OpsPlus) at 27d3e0c and [successful hosted CI](https://github.com/krishna-baviskar/OpsPlus/actions/runs/50404987418) for that Phase 4 SHA. Candidate publication and CI require approval.

## Evidence and acceptance

| Area                  | Local result                                                                                                                                                                    | Remaining scope                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Foundation            | React 5173, Express 4000, development MongoDB 27018, isolated MongoDB 27019 and compiled worker available. Readiness connected.                                                 | Hosted runtime and provider checks                         |
| Incident management   | Report, assignment, notes, concurrent draft conflict, resolution, rejection, retest, independent closure and recurrence passed in Chrome.                                       | External user acceptance                                   |
| GitHub                | Signed local issue fixture and twelve repeat deliveries preserved one imported incident.                                                                                        | Authorized repository webhook and delivery IDs             |
| Monitoring            | Controlled responses exercised four failures, one active incident, two successes, human closure and a new episode. Worker heartbeat recovered from database interruption.       | Approved public HTTPS endpoint and transport evidence      |
| SLA and notifications | Deadline and breach tests, inbox link and read-all flow passed.                                                                                                                 | Sustained delivery and scale                               |
| Security              | Existing authorization, signature, destination policy and configuration regressions passed. Staged text excluded configured secrets. The demo refused the development database. | Independent assessment and dependency advisory disposition |
| Workspace             | Chrome keyboard, reduced motion, responsive layouts and mobile monitoring passed. Viewer deep link succeeded. Five viewer axe checks returned zero violations.                  | Cross-browser, screen-reader and field testing             |
| Assessment            | Private viewer launcher, 25 screenshots, captioned video, diagrams and draft email prepared.                                                                                    | Genuine CodeZero sessions and final public links           |
| Deployment            | Proposed Render configuration and Atlas operator guide prepared.                                                                                                                | Account, budget, public exposure and deployment approvals  |

## Verification

Windows, Intel Core i5-12450HX, Node 26.5.0, npm 11.17.0 and Docker Engine 29.10.2. Baseline and final suites both passed 99 of 99 tests with zero failures or skips. Final API unit tests took 4.11 s for 57 tests, React 10.08 s for 13 and integration 12.30 s for 29. The API coverage rerun passed 86 tests and measured 82.82% statements and 84.64% lines in configured scope. Lint, type checks, production builds and offline lockfile dry run passed.

The production-preview Chrome drill restored all seven synthetic collections, including 44 incidents. Both sample explain plans used indexes. Four clients made 244 calls with 233 successful HTTP responses and 11 expected version conflicts. All 40 reports persisted. The viewer launcher seeded twice and retained three labeled records. Its API bound to 4097 and frontend to 5197. The viewer demo uses the test engine, so scheduled outage drills interrupt it briefly.

| Local metric                 |  Phase 5 | Candidate with capture |
| ---------------------------- | -------: | ---------------------: |
| LCP                          |   536 ms |                 612 ms |
| Maximum layout shift window  |   0.0864 |                 0.0822 |
| Longest observed interaction |   232 ms |                 352 ms |
| Health p95                   | 11.62 ms |               20.85 ms |
| Creation p95                 | 76.65 ms |               95.27 ms |
| Filtered list p95            | 76.22 ms |               58.33 ms |
| Transition p95               | 71.22 ms |               47.24 ms |
| Issue replay p95             | 47.75 ms |               24.41 ms |

The capture run added Chrome screencasting, JPEG writes and local workload contention. The longer interaction and create times need repeat measurements with matched conditions before attributing a cause. The interaction sample includes CPU throttling. Field INP and hosted Lighthouse results remain pending. Axe covered dashboard, incident explorer, monitoring, service levels and routing rules.

## Delivery materials

- [Video](opsplus-demo.mp4), [walkthrough](demonstration-guide.md) and [screenshots](screenshots/phase-06/)
- [README](../README.md), [changelog](../CHANGELOG.md), [security policy](../SECURITY.md) and [architecture diagrams](release-diagrams.md)
- [Deployment plan](operations/release-deployment.md), [backup](operations/backup-restore.md), [worker recovery](reliability/worker-recovery.md) and [troubleshooting](operations/incident-runbook.md)
- [Assessment mapping](assessment-mapping.md), [30 interview questions](interview-guide.md) and [pending CodeZero record](code0-experience.md)

The submission draft remains local in .local/assessment-email.md for review. No email was sent. The optional landing page remains deferred under the assessment-first gate. The service registry, demo roles, bounded history, single-organization policy, production user provisioning and outstanding [Phase 5 limitations](phase-05-report.md) require consideration before deployment.
