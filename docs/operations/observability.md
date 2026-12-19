# Observability

Use /api/health for process liveness, /api/ready for database readiness and the authenticated /api/monitoring/worker-status for the latest heartbeat. Track heartbeat age separately from process status. A healthy API can coexist with a stopped worker.

Correlate the X-Request-Id header with JSON logs. HTTP completion events carry relative route pattern, method, status and milliseconds. Access denial events include an error code. The worker records identity, consecutive interruptions, cycle timing for committed checks and recovery. Keep request bodies, URLs with query data, credentials and private notes out of exported logs. Restrict retention and access at the log destination. See [OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html).
