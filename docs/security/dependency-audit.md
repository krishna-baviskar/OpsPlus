# Dependency and CI record

The workspace retains the existing npm lockfile and dependency versions. npm ls --depth=0 returned the installed workspace inventory. An offline npm ci dry run with scripts and audit disabled completed successfully. Local builds used installed dependencies. A clean hosted install and dependency advisory review remain pending.

The checks workflow uses npm ci, Node 26, read-only repository permissions, checkout without persisted credentials and a 20-minute deadline. It runs type checking, lint, tests, builds, isolated integration tests and Chrome with database recovery. The hosted runner needs Google Chrome and Docker Compose. No production credentials are needed. Review action version pins before release.
