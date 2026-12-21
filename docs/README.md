# OpsPlus documentation

[Project overview](../README.md) · [Application](https://opspluse.vercel.app) · [Watch the local tour](opsplus-demo.mp4) · [Text transcript](demo-transcript.md)

## Start here

| Reader | First task | Next reference |
| --- | --- | --- |
| Invited collaborator | [Join the correct workspace](handbook.md#join-a-workspace) | [Account recovery and invitations](collaboration.md) |
| Organisation owner | [Create a team and grant access](handbook.md#manage-organisations-and-projects) | [Projects and repository installation](projects.md) |
| Engineer | [Handle an incident](handbook.md#handle-an-incident) | [Issue publication and conflicts](github-bridge.md) |
| Reviewer | [Test a resolution](handbook.md#3-resolve-and-verify) | [Permitted transitions](incident-lifecycle.md) |
| On-call operator | [Diagnose a symptom](troubleshooting.md) | [Operations checklist](runbook.md) |
| Developer | [Local setup](setup.md) | [Development](development.md) · [Code0 experience](code0-experience.md) |
| Evaluator | [Demo and sandbox](demonstration-guide.md) | [Verification record](runbook.md#walkthrough-verification) |

## Feature references

- **Identity and access** · [OAuth and connected accounts](oauth.md) · [Teams and invitation delivery](collaboration.md) · [Security](security.md)
- **GitHub** · [Connect repositories](projects.md) · [Synchronization architecture and migration](github-bridge.md) · [Failure matrix](github-bridge-report.md) · [Legacy webhook mode](github-integration.md)
- **Reliability** · [Monitoring](monitoring-architecture.md) · [Approved destinations](monitoring-security.md) · [Worker](monitoring-worker.md) · [Outage correlation](incident-correlation.md) · [Routing](automation-rules.md)
- **Operations** · [SLA targets](sla-policy.md) · [Metrics](reliability-metrics.md) · [Notifications](notification-engine.md) · [Incident runbook](operations/incident-runbook.md) · [Backup drill](operations/backup-restore.md)
- **Engineering** · [Architecture](architecture.md) · [Database](database.md) · [API](api-reference.md) · [Frontend](frontend-architecture.md) · [Design system](design-system.md) · [Motion](motion-system.md) · [Testing](testing.md) · [Vercel](vercel.md)
- **Development evidence** · [Five Code0 tasks](code0-experience.md) · [Original chat](codezero-review-1.md) · [Fixes](codezero-review-1-follow-up.md) · [Additional reliability work](code0-reliability-frontend-follow-up.md)

## Visual index

[Sign in](screenshots/oauth/login-1440.png) · [Register on mobile](screenshots/oauth/register-390.png) · [Connected accounts](screenshots/oauth/connected.png) · [Project list](screenshots/workflows/projects.png) · [Repository picker](screenshots/workflows/picker.png) · [GitHub issues](screenshots/workflows/issues.png) · [Publication](screenshots/github-bridge/preview-1440.png) · [Dashboard](screenshots/workflows/dashboard.png) · [Incident form](screenshots/workflows/creation.png) · [Investigation](screenshots/workflows/investigation.png) · [Verification](screenshots/workflows/verification.png) · [Monitoring](screenshots/workflows/monitoring.png) · [Notifications](screenshots/workflows/notifications.png) · [Closure](screenshots/workflows/closed.png)

## Scope and policies

Use the handbook and runbook for current instructions. Phase reports, baselines and review records are historical snapshots. Their test totals, deployment assumptions and screenshots belong to those checkpoints.

[Privacy Policy](https://opspluse.vercel.app/privacy) · [Terms of Service](https://opspluse.vercel.app/terms) · [Versioned policy text](../apps/web/src/legal/legalContent.ts)

[MIT License](../LICENSE) · [Contributing](../CONTRIBUTING.md) · [Accessibility](../ACCESSIBILITY.md) · [Security policy](../SECURITY.md)

