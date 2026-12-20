# OpsPlus on Vercel

Import the repository root as one [Vercel Services project](https://vercel.com/docs/services). Keep project-wide build, framework and output overrides unset. Use the root lockfile and the service definitions in vercel.json.

- **api** uses apps/api/src/index.ts as the Express source. Its service build runs `npm run build:vercel` inside apps/api and publishes only `dist/vercel`. The router preserves /api and /api/*, including the GitHub webhook and callback. The normal standalone server remains available for other hosts.
- **web** serves the Vite build and falls back to index.html for browser routes. Leave VITE_API_BASE unset so browser requests use /api on the same domain. API_PROXY_TARGET is only for standalone Vite development. Neither service makes server-side calls to the other, so there are no service bindings.
- **Worker** runs separately on an always-on host without a public endpoint. Run npm ci, npm run build -w @opsplus/api and npm run worker:start -w @opsplus/api from the repository root. Use the same database and integration configuration as the API. Monitoring and queued GitHub sync require this process.

## Configuration

Set MONGODB_URI to a verified TLS connection with a named database, JWT_SECRET to a strong random secret, and CORS_ORIGIN to the exact HTTPS frontend origin without a trailing slash. Use separate databases and secrets for preview and production. Optionally configure [email](collaboration.md#email-configuration) for invitation delivery and [GitHub App credentials](projects.md#operator-setup) before connecting repositories. Keep secrets out of VITE_ variables. Set the GitHub callback and webhook to the public project origin with paths /api/integrations/github/callback and /api/webhooks/github respectively.

## Smoke checks

Use Node 24.x on Vercel. From the repository root run `npm ci`, `npm run build` and, with the isolated test MongoDB running, `npm run test:vercel -w @opsplus/api`. The last command rebuilds the service, loads its handler in a CommonJS package scope, and verifies health, database readiness, authentication and missing routes. It reads the test connection settings and never needs production credentials.

The standard TypeScript build uses NodeNext and rewrites relative TypeScript imports to JavaScript paths. Its dist folder contains several programs. The Express builder can select app.js (the createApp factory) ahead of index.js (the default handler). That folder also relies on its parent package for ESM metadata. Keep the separate Vercel output directory. Its only entry is index.mjs, with local imports bundled and npm dependencies resolved by Node. Neither the standalone listener nor the monitoring worker is an entry in this directory.

For a clean deployment, remove dashboard overrides, check the service build output for index.mjs, and redeploy without reusing the old build cache. Set CORS_ORIGIN to https://opspluse.vercel.app for that production domain. The MongoDB URI must include the intended database between the hostname and any query string. A bare trailing slash fails production validation. Keep certificate and hostname verification enabled.

Check https://opspluse.vercel.app/api/health for HTTP 200 and status ok, then https://opspluse.vercel.app/api/ready for HTTP 200 and database connected. A 503 during initialization warrants checking production environment settings, TLS and Atlas network access. A loader failure before Express starts warrants checking the selected artifact and build cache.

For an unlinked checkout, export development settings with an isolated MongoDB and run vercel dev --local at the root. For a linked development project, run vercel dev. Verify that /login and /dashboard load the SPA on refresh, /opsplus.svg returns SVG, /api/ready returns JSON with HTTP 200, anonymous /api/auth/me returns 401 and /api/missing returns an API 404. Repeat on the deployed domain before opening registration.
