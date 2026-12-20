# OpsPlus 1.0.0-rc.1 release verification

## Published revision and local candidate

Public `main` was verified at `2f05bd881b224625ca60d1a592ea3e366d930b56`. [GitHub Actions run 50478352386](https://github.com/krishna-baviskar/OpsPlus/actions/runs/50478352386) passed for that revision. The subsequent TLS, monitoring and incident reliability work, test additions, workflow pins and assessment evidence are in the local candidate. Publication, the final SHA and its hosted CI result are pending.

The newer local candidate passed **122 tests on rerun** (72 API unit, 18 React, 32 MongoDB integration). The first integration run timed out in the login rate-limit test. All 32 integration tests passed on the separate rerun. API line coverage was **86.84%**. Lint, type checking and both production builds passed.

The coverage command reran 104 API tests. The Chrome workflow also passed locally before the documentation audit. The audit checked 189 local Markdown references, verified the public release artifacts and tested environment initialization in a disposable directory. The recorded 3:50 video shows local synthetic workflows, including a signed GitHub fixture and controlled service responses. Production deployment and live integration evidence are pending.

## Publication manifest

The original review covered 29 modified paths and 13 untracked files. The proposed commit adds the approved release documentation updates. Include only the following 48 files, subject to final diff review and approval.

```text
.github/workflows/ci.yml
README.md
apps/api/src/config/env.ts
apps/api/src/database/mongoose.ts
apps/api/src/database/tls.ts
apps/api/src/modules/incidents/contract.ts
apps/api/src/modules/incidents/inputs.ts
apps/api/src/modules/incidents/repository.ts
apps/api/src/modules/incidents/routes.ts
apps/api/src/modules/incidents/service.ts
apps/api/src/modules/monitoring/engine.ts
apps/api/src/modules/monitoring/routes.ts
apps/api/src/modules/phase2.ts
apps/api/src/server.ts
apps/api/src/workers/monitoring.worker.ts
apps/api/src/workers/retry-loop.ts
apps/api/tests/fixtures/monitoring-child.ts
apps/api/tests/integration/incidents.test.ts
apps/api/tests/integration/monitoring.test.ts
apps/api/tests/integration/worker-crash.test.ts
apps/api/tests/unit/monitoring.test.ts
apps/api/tests/unit/production.test.ts
apps/api/tests/unit/retry-loop.test.ts
apps/web/src/pages/Create.tsx
apps/web/src/pages/Detail.tsx
apps/web/src/pages/Reliability.tsx
apps/web/src/pages/Shell.tsx
apps/web/src/services/workspace.ts
apps/web/src/tests/operations.test.tsx
apps/web/src/tests/workspace.test.tsx
apps/web/tsconfig.json
docs/assessment-mapping.md
docs/code0-activity-3-prompt.md
docs/code0-activity-3-report.md
docs/code0-experience.md
docs/code0-reliability-frontend-follow-up.md
docs/codezero-review-1-follow-up.md
docs/codezero-review-1.md
docs/demonstration-guide.md
docs/operations/deployment-readiness.md
docs/release-blockers.md
docs/release-verification.md
docs/screenshots/codezero-screen/image.png
docs/security/auth-review.md
docs/security/dependency-audit.md
docs/security/release-tls-follow-up.md
docs/security/security-audit.md
docs/setup.md
```

The manifest includes source, tests, CI and documentation, plus the supplied Activity 1 screenshot. The screenshot shows the Code0 chat and no visible credentials. The public demo video is already in the base revision. Keep the repo-root and workspace environment files, demo password, private email, generated builds and coverage, recording cache, dependency directories, backup archives, database dumps and logs out of the commit. Keep sanitized environment examples tracked. A local scan found no matches for the configured secret values in publishable paths. Recheck newly collected transcripts and screenshots before adding them.

## Proposed publication procedure

Commit message: `release: harden OpsPlus and finalize assessment evidence`

These commands are prepared for a later approved publication. The private local manifest contains the exact paths above. Review any changes to that manifest before staging.

```powershell
git status --short --branch
git diff --check
git add --pathspec-from-file=.local/release-files.txt
git diff --cached --check
git diff --cached --stat
git diff --cached --name-only
git diff --cached
git commit -m "release: harden OpsPlus and finalize assessment evidence"
git rev-parse HEAD
git push https://github.com/krishna-baviskar/OpsPlus.git HEAD:refs/heads/feature/phase-06-final-release
```

Review staged content for secrets and personal data before the commit. Verify the public release branch points at the recorded full SHA. Open [GitHub Actions](https://github.com/krishna-baviskar/OpsPlus/actions), filter by the release branch, and check a completed successful run whose `head_sha` equals the candidate SHA. Confirm the install, lint, type check, tests, builds, isolated integration and Chrome steps. Record the URL and SHA in the private submission draft. A prior green run applies only to its own SHA.

After separate approval to update `main`, check its current remote SHA and confirm it is an ancestor of the tested candidate. Stop on any unexpected branch movement or divergence. The approved exact SHA can then be pushed without forcing.

```powershell
git ls-remote https://github.com/krishna-baviskar/OpsPlus.git refs/heads/main
git merge-base --is-ancestor <observed-main-sha> <tested-candidate-sha>
git push https://github.com/krishna-baviskar/OpsPlus.git <tested-candidate-sha>:refs/heads/main
```

Replace the two placeholders before running the commands. Proceed only if the ancestry check exits zero. Verify the SHA and hosted result on `main`, confirm the public links work from a signed-out browser, then update the draft with the verified result. Keep the draft private until the applicant approves sending it.

## Remaining gates

- **Assessment.** Obtain at least two more genuine Code0 activities to reach the minimum of three. Record original responses, developer decisions and actual verification. See [the activity log](code0-experience.md) and [assessment mapping](assessment-mapping.md).
- **Publication.** Obtain approval for the newer candidate and match hosted CI to its published SHA. See the [release register](release-blockers.md).
- **Production.** Obtain independent security sign-off and deployment authorization. Verify the actual database TLS configuration, restricted ingress and egress, production account provisioning, live webhook delivery, approved monitoring, recovery and smoke tests. Local evidence does not close these deployment gates.
