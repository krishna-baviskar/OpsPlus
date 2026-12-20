# OpsPlus on Vercel

Import the repository root as one [Vercel Services project](https://vercel.com/docs/services). Keep project-wide build, framework and output overrides unset. Use the root lockfile and the service definitions in vercel.json.

- **api** runs the Express export in apps/api/src/index.ts. The router preserves /api and /api/*, including the GitHub webhook and callback. The normal standalone server remains available for other hosts.
- **web** serves the Vite build and falls back to index.html for browser routes. Leave VITE_API_BASE unset so browser requests use /api on the same domain. API_PROXY_TARGET is only for standalone Vite development. Neither service makes server-side calls to the other, so there are no service bindings.
- **Worker** runs separately on an always-on host without a public endpoint. Run npm ci, npm run build -w @opsplus/api and npm run worker:start -w @opsplus/api from the repository root. Use the same database and integration configuration as the API. Monitoring and queued GitHub sync require this process.

## Configuration

Set MONGODB_URI to a verified TLS connection with a named database, JWT_SECRET to a strong random secret, and CORS_ORIGIN to the exact HTTPS frontend origin without a trailing slash. Use separate databases and secrets for preview and production. Configure [email](collaboration.md#email-configuration) before signup and [GitHub App credentials](projects.md#operator-setup) before connecting repositories. Keep secrets out of VITE_ variables. Set the GitHub callback and webhook to the public project origin with paths /api/integrations/github/callback and /api/webhooks/github respectively.

## Smoke checks

For an unlinked checkout, export development settings with an isolated MongoDB and run vercel dev --local at the root. For a linked development project, run vercel dev. Verify that /login and /dashboard load the SPA on refresh, /opsplus.svg returns SVG, /api/ready returns JSON with HTTP 200, anonymous /api/auth/me returns 401 and /api/missing returns an API 404. Repeat on the deployed domain before opening registration.
