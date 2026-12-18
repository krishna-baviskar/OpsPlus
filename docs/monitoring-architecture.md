# Monitoring architecture

The authenticated API stores service configuration in monitors. The separate worker claims due documents, checks an approved URL, then writes the latest sample and pending work in one conditional update. A pending sample prevents another claim. Processing upserts history and applies the outage or recovery signal before clearing the matching pending ID. A restart replays unfinished work. MongoDB standalone installations need no replica set.

The shared incident model, counter, priority matrix, embedded audit events and human transitions apply to monitoring incidents. The worker periodically evaluates SLA targets and delivers notifications from persisted activity. See [worker operation](monitoring-worker.md), [destination policy](monitoring-security.md), [correlation](incident-correlation.md), [assignment](automation-rules.md), [targets](sla-policy.md), [notifications](notification-engine.md) and [metrics](reliability-metrics.md).
