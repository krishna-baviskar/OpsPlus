# Release security follow-up

| Finding                                   | Before                                                                                                | After                                                                                                                                                                                                                                             |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production MongoDB TLS                    | Configuration checked whether TLS was requested and accepted options that weakened peer verification. | Configuration and connection startup reject verification-disabling options and explicit TLS disable. The production driver explicitly enables TLS, certificate validation and Node's hostname check. Explicit private CA trust remains available. |
| GitHub Actions                            | Both external actions used mutable v5 tags.                                                           | Checkout v5.1.0 and setup-node v5.0.0 are pinned to full official commits. Workflow permissions, credential handling and steps are unchanged.                                                                                                     |
| Login throttling and session invalidation | Counters were local to each process and browser sign-out cleared local state.                         | Runtime behavior stays the same. The deployment guide explains shared edge throttling, trusted proxy requirements and server-side token revocation.                                                                                               |

## Files and tests

Production validation is in `apps/api/src/config/env.ts` and `apps/api/src/database/tls.ts`. Driver options are in `apps/api/src/database/mongoose.ts`. Both entry points pass production mode. The 12 new cases in `apps/api/tests/unit/production.test.ts` cover mixed case, encoded and repeated flags, disabled TLS aliases, SRV, safe explicit flags and a custom CA URI. CI pins are in `.github/workflows/ci.yml`.

Lint, type checking and both production builds passed. All 113 tests passed, comprising 69 API unit, 14 React and 30 MongoDB integration tests. There were no skipped tests. A separate loopback TLS peer using a temporary certificate rejected an untrusted certificate and a mismatched hostname, and accepted a TLS handshake when given the trusted CA and matching hostname. That peer tested the driver handshake only. The MongoDB integration suite used the existing isolated database.

## Independent verification

With the isolated MongoDB test service running, execute:

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:integration
npm.cmd run build
```

Use an authorized TLS-enabled staging database to verify production readiness with the intended private CA and DNS name. Verify that untrusted certificates and hostname mismatches fail connection and readiness. Recheck the pinned action commits against the official release tags and require a successful hosted run for the published revision when authorized.

No npm dependency changed. The [dependency record](dependency-audit.md) captures zero reported advisories, 450 verified registry signatures and 149 attestations from the previous audit. The revised CI workflow, production proxy behavior and independent human security sign-off remain pending.
