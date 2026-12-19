# Operations runbook

1. Capture the UTC time, affected workflow, request ID and status code. Check liveness and readiness independently.
2. For 503s inspect MongoDB health, connection capacity and certificate configuration. Restore connectivity and wait for readiness. Check the saved version before retrying a write.
3. For stale monitoring compare worker heartbeat, pending samples and lease expiry. Restore the worker under supervision. Allow expired leases to be reclaimed. Check history before requesting a manual probe.
4. For conflicts reload the incident, reconcile the draft and resubmit deliberately. Require fresh human evidence for verification.
5. For delayed notifications check worker logs and persisted activity. Confirm recipient and read status after reconciliation.
6. For suspected data loss preserve the original database and logs. Test an isolated recovery copy before approving any cutover.
