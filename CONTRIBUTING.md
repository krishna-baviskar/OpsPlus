# Contributing to OpsPlus

Thank you for your interest in improving OpsPlus! Contributions—bug reports, documentation updates, accessibility improvements, tests, and code fixes—are welcome.

## Getting started locally

Prerequisites: Git, Node.js 24 or 26 with npm, and Docker Compose. (On Windows PowerShell, use `npm.cmd` if script execution policy blocks `npm`.)

```sh
git clone https://github.com/krishna-baviskar/OpsPlus.git
cd OpsPlus
npm ci
npm run env:init
npm run docker:up
npm run dev
```

In a second terminal, start the background worker for monitoring, SLA reconciliation, notifications, and GitHub synchronization:

```sh
npm run dev:worker
```

See [docs/setup.md](docs/setup.md) and [docs/development.md](docs/development.md) for Windows setup, workspace boundaries, and development accounts.

## How to contribute

1. **Check existing issues and docs** before starting significant work so changes stay aligned with the current architecture.
2. **Fork and branch** from `main` using a descriptive branch name (for example, `fix/monitoring-retry` or `docs/webhook-setup`).
3. **Keep changes focused and minimal**:
   - Follow strict TypeScript, native ESM, and colocated module boundaries (`apps/api` and `apps/web`).
   - Run `npm run format` for consistent Prettier formatting.
   - Preserve existing UI/UX design tokens, light/dark themes, reduced-motion handling, and accessibility semantics.
   - Keep API authorization, optimistic concurrency checks, and independent incident verification intact.
   - Never commit `.env` files, credentials, private keys, tokens, cookies, customer records, or production database URIs.
4. **Update documentation and tests** when behaviour, routes, configuration, or contracts change.
5. **Open a pull request** describing:
   - What changed and why.
   - Which verification commands you ran and their results.
   - Screenshots (using synthetic test data only) for visible UI changes across desktop and mobile.

## Verification checklist

Use the isolated test database (`MONGO_TEST_PORT=27019`)—never point tests at a shared or production database.

```sh
npm run docker:test:up
npm run typecheck
npm run lint
npm test
npm run test:integration
npm run build
npm run test:vercel -w @opsplus/api
```

Browser end-to-end checks require local Chrome and should be run sequentially because some harnesses share ports (see [docs/runbook.md](docs/runbook.md#verify-a-release)):

```sh
npm run test:browser
npm run test:team
npm run test:projects
node apps/web/e2e/workspace.mjs --bridge
node apps/web/e2e/workspace.mjs --oauth --release
node apps/web/e2e/legal.mjs
```

## Reporting bugs and sensitive issues

- **General bugs & enhancements**: Open an issue at [github.com/krishna-baviskar/OpsPlus/issues/new](https://github.com/krishna-baviskar/OpsPlus/issues/new) with reproduction steps, expected vs. actual behaviour, approximate UTC time, and sanitized request IDs. See [docs/troubleshooting.md](docs/troubleshooting.md).
- **Security vulnerabilities**: Follow [SECURITY.md](SECURITY.md)—do **not** open a public issue.
- **Accessibility barriers**: Follow [ACCESSIBILITY.md](ACCESSIBILITY.md).

## Licensing

OpsPlus is licensed under the [MIT License](LICENSE). By submitting a contribution, you agree that your contribution will be licensed under the same MIT License.

## Maintainer contact

**Krishna Baviskar** — [krishnabaviskar40@gmail.com](mailto:krishnabaviskar40@gmail.com)
