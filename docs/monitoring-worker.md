# Running the worker

With the existing API environment and MongoDB running, use `npm run dev:worker` from the root. For compiled operation run `npm run build` then `npm run worker:start`. Run under a supervisor that restarts startup failures. SIGINT or SIGTERM stops the loop after the current cycle.

Each process claims one due service at a time. A unique lease expires after 30 seconds. Finishing a check requires the same unexpired token on an enabled service. Disabling invalidates the token. The worker drains up to 20 pending checks per pass, reviews up to 50 incidents and waits two seconds before the next cycle. Intervals are minimum delays after completion. Inspect /api/monitoring/worker-status for the latest heartbeat. Heartbeats expire after five minutes. A stale heartbeat can reflect slow work or lost connectivity.
