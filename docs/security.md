# Security

Zod validates API settings. Express uses Helmet, a single configured CORS origin and a 32 KiB JSON limit. Errors use fixed public messages. Pino logs request identifiers, methods, HTTP status and timing. Startup and database errors log error names and controlled messages. Logger redaction covers common top-level credential fields and the middleware avoids logging raw bodies, headers, URLs and driver errors.

Compose binds MongoDB ports to host loopback and uses distinct generated credentials. Local environment files and private key files are ignored. The Vite client receives only public configuration. Production will require a scoped database account, HTTPS and managed secrets.

Future work includes authentication and authorization, secure sessions, GitHub HMAC verification over the raw payload, repository allowlisting, rate limiting, audit trails and idempotent webhook processing.
