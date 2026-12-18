# Architecture

```mermaid
flowchart LR
  Browser["React status page"] -->|"Relative /api requests"| Vite["Vite dev proxy"]
  Vite --> Express["Express routes and middleware"]
  Express --> Lifecycle["Mongoose connection"]
  Lifecycle --> Mongo["Docker MongoDB development"]
  Tests["Integration tests"] --> TestMongo["Docker MongoDB test profile"]
```

The root workspace owns shared dependencies and quality commands. The browser renders independent liveness and readiness queries, validates response shapes and presents network errors. Express composes middleware and HTTP routes in app.ts so tests can instantiate it without starting the production listener. server.ts owns environment validation, database startup and process shutdown. The database module opens one connection per runtime, exposes bounded ping checks and allows tests to create independently owned connections.

## Incident engine

```mermaid
flowchart LR
  Client["Authenticated incident client"] --> Auth["JWT verification and role policy"]
  GitHub["GitHub Issues"] --> Raw["Raw body, HMAC and repository allowlist"]
  Auth --> Service["Incident service"]
  Raw --> Service
  Service --> Priority["Priority matrix"]
  Service --> Rules["Lifecycle and verification rules"]
  Service --> Repo["Incident repository"]
  Repo --> DB["MongoDB users, counters and incidents"]
```

The manual and GitHub adapters validate their input and use the same incident schema and classification policy. The webhook parser runs ahead of the general JSON parser. Human actor IDs come from authenticated users. The GitHub adapter uses a system actor. Lifecycle policy lives outside Express, and the incident service validates roles, state, version and evidence before calling the repository.

The repository uses an atomic version-and-status predicate and writes related state fields and an embedded audit entry together. Connection startup waits for feature indexes when the new routes are enabled. The unique GitHub issue index prevents duplicates across instances, including concurrent requests that pass the initial lookup.

Future integration boundaries include additional ingestion adapters, repository administration, a durable webhook queue, tenant isolation, service levels, escalation and notification workers, dedicated audit storage and distributed tracing.

## Phase 4 service monitoring

The [monitoring worker](monitoring-architecture.md) shares the API database and incident lifecycle. It runs in a separate Node process.
