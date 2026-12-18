# Testing

Run npm.cmd test for the fast suite. Supertest covers configuration, liveness, readiness transitions, parser failures and safe errors without using MongoDB. The React Testing Library suite exercises branding, loading, successful status, 503 handling, manual refresh and network errors using mocked HTTP responses.

Run npm.cmd run docker:test:up before npm.cmd run test:integration. The integration suite constructs a localhost connection for opsplus_test from dedicated test settings. It uses a randomly named collection, removes it after execution, tests wrong-password authentication, and checks readiness before and after closing the test connection. A missing or misconfigured service fails the suite.

Observed locally on Windows with Node 26.5.0: seven API tests, three React tests and two MongoDB integration tests passed. Local lint, type checking and both builds also passed. See the [execution report](phase-01-report.md) for live-service checks. CI uses a fresh Linux runner and generates disposable credentials and volumes for each run. Hosted workflow execution is pending.
