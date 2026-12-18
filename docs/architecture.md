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

Future modules can add route groups under /api/auth, /api/repositories, /api/incidents, /api/webhooks/github and /api/dashboard, with request validation near route boundaries and business decisions in services. Add repositories when persistence logic needs its own boundary. Review the webhook route's parser ordering when introducing raw-body signature verification.
