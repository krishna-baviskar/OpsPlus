# Security policy

This project is an actively developed free beta release candidate. OpsPlus does not hold SOC 2, ISO 27001, HIPAA, PCI DSS, or similar third-party security certifications, and no bug bounty program is offered.

## Reporting a vulnerability

Please **do not** report security vulnerabilities in public GitHub issues or pull requests.

Report security concerns privately using either:

- **GitHub private vulnerability reporting** (when enabled on this repository), or
- **Email**: **Krishna Baviskar** — [krishnabaviskar40@gmail.com](mailto:krishnabaviskar40@gmail.com)

Please include:

- Affected commit or revision, route, and component.
- Impact assessment and minimal steps to reproduce using isolated/synthetic data.
- Sanitized evidence and any relevant request ID.

**Never** send passwords, OAuth client secrets, GitHub App private keys, JWT secrets, session cookies, recovery keys, invitation tokens, database connection strings, webhook secrets, or customer information.

## Scope and responsible handling

- Test only accounts, organisations, projects, and repositories that you own or have explicit permission to test.
- Avoid disrupting service availability, evading rate limits, or probing third-party systems without authorization.
- For self-hosted or deployed operators: rotate affected credentials through the provider, invalidate affected sessions (`tokenVersion` increment / password reset / provider unlink), and preserve sanitized logs.

## Implemented controls and references

- [Security overview](docs/security.md)
- [API security controls](docs/security/api-security.md)
- [Authentication review](docs/security/auth-review.md)
- [Monitoring destination policy (SSRF/TLS guards)](docs/monitoring-security.md)
- [Incident runbook](docs/operations/incident-runbook.md)
- [Release gates and known limitations](docs/release-blockers.md)
