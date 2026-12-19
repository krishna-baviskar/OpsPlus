# Engineering interview guide

Use these prompts to explain the running system. The applicant should supply their own motivation and personal experience.

1. **Why OpsPlus?** A checkout incident makes ownership, retries and independent acceptance visible in one workflow. See the [recorded example](demonstration-guide.md).
2. **What problem does it solve?** A bug report, investigation notes and proof of a fix live together. The detail view in apps/web/src/pages/Detail.tsx presents that record.
3. **Why MERN?** React renders changing queues, Express handles HTTP, Node runs asynchronous probes and MongoDB supports conditional document updates. The API and UI share TypeScript conventions.
4. **Monorepo structure?** Root package.json coordinates apps/api and apps/web. The worker is a separate API entry point.
5. **Browser communication?** apps/web/src/services/workspace.ts supplies a fetch client, bearer header, timeouts and TanStack Query caching.
6. **Database access?** apps/api/src/database/mongoose.ts opens a bounded connection pool. Incident models use Mongoose and monitoring also uses driver collections.
7. **Authentication?** modules/auth/auth.ts verifies scrypt credentials, issues a 15-minute JWT and reloads active identity and token version on authenticated requests.
8. **Roles?** Server permit checks protect each action. Shell.tsx and Detail.tsx expose actions according to role and current state.
9. **Manual creation?** Create.tsx sends the form to POST /api/incidents. The service validates input, computes priority, allocates a number and records the creation event.
10. **GitHub ingestion?** modules/github/routes.ts translates eligible issues from allowed repositories into the shared incident model.
11. **Authenticity?** The adapter validates HMAC-SHA256 against the exact raw request bytes before decoding JSON. It uses a timing-safe comparison.
12. **Deduplication?** Unique GitHub repository/issue pairs, active monitor identity and creation signal IDs are indexed in modules/incidents/model.ts.
13. **Numbering?** repository.ts increments a counter atomically. Incident numbers have a unique index. A failed insert can leave a gap.
14. **Concurrent edits?** Conditional updates include version and status, append activity and increment the version together. A stale editor receives 409 and keeps the draft.
15. **Scheduling?** The monitoring engine claims a due service for 30 seconds. Result writes require the current unexpired lease.
16. **False alarms?** Three consecutive failures trigger DOWN by default. An intervening success resets the failure count.
17. **Recovery versus resolution?** Two successful probes restore health. Only a human can document an incident resolution.
18. **Why separate review?** A passing health endpoint can coexist with a broken receipt workflow. The verifier must differ from the resolver and provide evidence.
19. **SLA timing?** modules/monitoring/policy.ts uses UTC creation time and priority targets. Investigation and first resolution stop separate clocks. The last 20% signals risk.
20. **Notifications?** The worker reconciles activity into unique user/event keys. Replays retain the stored read state.
21. **Database outage?** Readiness and database-backed operations returned 503 in the isolated drill. The recovered database retained the closed record.
22. **Restart?** A later worker can reclaim expired leases and drain pending samples. History upserts use the same sample ID.
23. **Monitoring destinations?** The worker accepts approved HTTPS paths, validates public IPv4 answers, pins the connection and checks the TLS host. See [policy](monitoring-security.md).
24. **Concurrency evidence?** Twelve same-version transitions gave one success and eleven conflicts. Twenty concurrent drains preserved a single outage incident.
25. **Benchmark interpretation?** Four local clients ran short workloads against a synthetic database. The measurements describe that host and workload only.
26. **CodeZero usage?** The [activity log](code0-experience.md) has proposed tasks. A genuine chat session is pending.
27. **Which suggestions were verified?** No CodeZero recommendation has recorded evidence. Record the actual suggestion, decision, change and test when available.
28. **Limitations?** Review the [release register](release-blockers.md). The solution also assumes a single organization and bounded activity history.
29. **Scaling?** Size database pools across replicas, use shared rate limiting, measure worker lag and partition reconciliation if the sweep becomes expensive.
30. **Next improvement?** Validate live delivery and monitoring on approved infrastructure, then measure field performance and address the largest measured bottleneck.
