# Identity and authorization

Passwords use salted scrypt. Sign-in uses a generic failure and a process-local IP window. Authorization checks the signed subject, issuer, audience, expiry and token version against an active database user. The browser holds the bearer in memory and clears cached queries on logout. A same-origin reload can recover the existing token using a tab identifier paired with a SameSite Strict, HttpOnly cookie scoped to the session endpoint. Production requires HTTPS. Reload never extends the original 15-minute deadline. Logout removes the tab identifier and requests cookie deletion. Server revocation requires changing the user token version or deactivating the account.

Administrative writes require ADMIN. Human review remains independent of the resolver. Notification reads and updates bind to the authenticated user. The current policy assumes a single organization. Use a shared rate limiter at the trusted edge for multiple replicas. The server currently trusts the direct peer address. See [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html).

## Release guidance for login and sign-out

The API keeps a ten-attempt, one-minute window per direct peer IP in each process. Proxied clients can share that peer IP, and replicas count separately. Use a shared edge limit for the sign-in route across replicas. Keep the API reachable only from the intended ingress. If a future trusted-proxy change is needed, limit trust to the actual proxy topology, overwrite inbound forwarding headers at the edge, and validate both direct and proxied client attribution before rollout. Preserve the existing generic login responses. No limiter code or infrastructure changed.

Signing out clears the browser's in-memory bearer and query cache. The 15-minute bearer remains usable until expiration unless the server increments the user's tokenVersion or deactivates the user. Test revocation with an isolated test identity and verify that previously issued requests then return 401. See the existing revoked-token integration test.
