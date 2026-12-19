# Deployment decision

**BLOCKED** pending independent security and dependency review, verified deployment settings and approved live HTTPS monitoring. Hosted CI evidence remains pending.

Provision a static UI with an explicit API origin, an HTTPS edge, an always-on Node API, a separately supervised worker and MongoDB with TLS, backups and a scoped application user. Keep database ports private. Forward the exact public HTTPS origin through CORS_ORIGIN. The current API uses the direct peer for rate limiting. Configure edge limits and verify proxy trust before rollout.

Set NODE_ENV=production, inject independent random JWT_SECRET and optional GITHUB_WEBHOOK_SECRET values, pair webhook configuration with GITHUB_REPOSITORY_IDS, and configure MONITOR_URLS only for approved public HTTPS paths. Use a named database with TLS, preferably a managed secret reference. Keep LOG_LEVEL at info or more restrictive. Store no secrets in VITE-prefixed variables. Validate readiness, worker heartbeat, role-based workflows, restore procedures and monitoring egress before accepting traffic.
