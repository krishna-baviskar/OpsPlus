# GitHub Issues integration

For bidirectional synchronization, see the [operator guide](github-bridge.md) and [local verification report](github-bridge-report.md).

For multiple projects and automatic imports use the [GitHub App setup](projects.md). The following legacy workflow is limited to the default workspace.

## Legacy repository webhooks

1. Choose a controlled test repository and obtain its immutable numeric repository ID using the [repository API](https://docs.github.com/en/rest/repos/repos#get-a-repository).
2. Set `GITHUB_REPOSITORY_IDS` to a comma-separated list in the ignored API environment file. Set `GITHUB_WEBHOOK_SECRET` to a distinct high-entropy string of at least 32 characters. Restart the API.
3. Configure an HTTPS endpoint for `/api/webhooks/github`. For a local demonstration, use an HTTPS tunnel in front of a path-filtering proxy that permits only this POST route. Point the private proxy target at Express on port 4000. Keep MongoDB and the rest of the API outside the tunnel route.
4. In repository webhook settings, use the HTTPS payload URL, `application/json`, the same webhook secret, the Issues event, and an active webhook.
5. Inspect the initial ping delivery. Create an issue with the exact `bug` label or apply that label later. Verify the stored link and incident number through the authenticated incidents API. Redeliver the event and verify that one incident and one creation event remain.

The API verifies the SHA-256 signature on the original bytes before decoding JSON. It limits the raw body to 256 KiB and accepts uncompressed JSON. The event and delivery headers are validated independently. Follow [GitHub webhook validation guidance](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries).

Eligible events are `issues.opened` with a current `bug` label and `issues.labeled` where the added label and current label list both confirm `bug`. Matching is case-insensitive and exact. Pull-request payloads and issue closure events are ignored. Repository IDs must appear in the allowlist. The initial authenticated ping acknowledges setup.

| Result                            | Response                                              |
| --------------------------------- | ----------------------------------------------------- |
| Created                           | 201 with incident ID, incident number and delivery ID |
| Canonical incident already exists | 200 with the same incident identifiers                |
| Ping or ignored event             | 200 with the outcome                                  |
| Invalid signature or repository   | 401 or 403                                            |
| Invalid payload, content or size  | 400, 415 or 413                                       |
| Database unavailable              | 503, eligible for operator redelivery                 |

The unique partial MongoDB index on repository ID and issue ID controls deduplication even when deliveries use different IDs or run concurrently. Replays preserve notes, state, assignment, verification data and timestamps. The creation audit records its first delivery ID. Every successful acknowledgement includes the current delivery ID. Failed writes remain retryable and do not create successful delivery records.

Check the delivery log and use GitHub's manual redelivery after fixing a failure. GitHub does not automatically redeliver failed events. A future durable queue can take over once it can accept events durably within GitHub's response window. See [GitHub failed delivery handling](https://docs.github.com/en/webhooks/using-webhooks/handling-failed-webhook-deliveries).

Phase 2 was exercised with signed GitHub-format requests to a real local API backed by MongoDB. Public GitHub delivery requires a configured webhook and HTTPS endpoint.
