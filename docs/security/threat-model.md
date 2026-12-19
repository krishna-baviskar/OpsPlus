# Defensive design review

| Boundary | Data and failure | Control | Remaining operational dependency |
| --- | --- | --- | --- |
| Browser to API | Bearer identity, unintended writes | Short expiry, server-side actor lookup, role checks, validated bodies | HTTPS termination and permitted origin |
| GitHub to API | Forged or repeated issue delivery | Signed raw body, repository list, unique issue identity | Independent secret rotation |
| Worker to service | Unapproved destination or oversized response | Exact HTTPS list, public IPv4 checks, pinned connection, bounded headers and deadline | Egress controls and approved transport test |
| API and worker to MongoDB | Concurrent changes, interrupted work | Version filters, partial unique indexes, lease tokens and replayable pending samples | Clock synchronization, least privilege, recovery copies |
| Operators and CI | Credentials or private records in diagnostics | Synthetic fixtures, ignored backup files, structured event fields | Access controls and short retention |

Prioritize unauthorized changes, lost evidence and unintended outbound requests before availability and performance. The review uses the [OWASP verification framework](https://asvs.owasp.org/) as a reference. Independent security assessment is pending.
