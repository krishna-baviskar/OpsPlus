# Outage correlation

The default policy requires three consecutive failures. The first failures mark the service degraded. Entering DOWN creates an incident when the service has no active incident. MongoDB enforces one active monitorId with a partial unique index covering NEW through VERIFIED. A unique sparse signalId guards creation retries. Concurrent attempts can leave gaps in incident numbering.

Two consecutive successes restore health. Recovery adds evidence to active incidents and leaves status decisions with humans. A new outage after recovery adds an event to an existing active incident or starts a new episode after closure or cancellation. History links episodes by monitorId. Continued failure during the same outage cannot create another episode. Automated activity reserves capacity for human actions near the existing 200-entry limit.
