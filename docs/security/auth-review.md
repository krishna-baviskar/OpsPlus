# Identity and authorization

Passwords use salted scrypt. Sign-in uses a generic failure and a process-local IP window. Authorization checks the signed subject, issuer, audience, expiry and token version against an active database user. The browser holds the bearer in memory and clears cached queries on logout. A reload requires another login. Server revocation requires changing the user token version or deactivating the account.

Administrative writes require ADMIN. Human review remains independent of the resolver. Notification reads and updates bind to the authenticated user. The current policy assumes a single organization. Use a shared rate limiter at the trusted edge for multiple replicas. The server currently trusts the direct peer address. See [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html).
