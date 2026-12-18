# Security

Zod validates API settings. Express uses Helmet, a single configured CORS origin and a 32 KiB JSON limit. Errors use fixed public messages. Pino logs request identifiers, methods, HTTP status and timing. Startup and database errors log error names and controlled messages. Logger redaction covers common top-level credential fields and the middleware avoids logging raw bodies, headers, URLs and driver errors.

Compose binds MongoDB ports to host loopback and uses distinct generated credentials. Local environment files and private key files are ignored. The Vite client receives only public configuration. Production will require a scoped database account, HTTPS and managed secrets.

## Phase 2 controls

- User passwords are salted with fresh random bytes and hashed with scrypt using N=32768, r=8 and p=3. Unknown users take the same hash path as ordinary password failures. [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- Admin and reviewer bootstrap is explicit and limited to the development environment and database. Existing emails are preserved. Login applies a process-local per-IP quota of ten attempts per minute and caps tracked IPs. Proxies are untrusted by default.
- JOSE verifies signed 15-minute JWTs and checks signature, algorithm, issuer, audience, expiration, subject and token version. Each protected request reloads the active user and role. Incrementing `tokenVersion` revokes existing tokens. Role checks and independent review rules run on the server.
- The GitHub adapter verifies the raw-body HMAC using a timing-safe comparison, enforces request size and content type, and filters allowed repository IDs. The webhook response returns identifiers rather than incident content. [GitHub webhook signature guidance](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries)
- Strict Zod schemas bound input sizes and whitelist fields and query parameters. Work notes stay in the restricted activity endpoint. Treat externally supplied text and evidence references as plain text when rendering the frontend.

Production deployment needs HTTPS, scoped database credentials, managed secrets, distributed login throttling for multiple instances, and a session and account administration policy.

## Phase 4 service monitoring

The [destination policy](monitoring-security.md) restricts monitoring to HTTPS endpoints on an operator-managed list. Only administrators may register, change or schedule checks.
