# Frontend architecture

React Router handles sign-in, redirects, public system status and the authenticated shell. App owns the in-memory bearer session and clears TanStack Query on logout or expiry. On reload, a tab uses a random session identifier and a path-scoped HttpOnly cookie to restore the same unexpired token before routing. The API verifies the active user and token version again. Only the identifier and workspace preference go into sessionStorage. Temporary failures allow retry without losing the requested URL. Status continues to use the public health contract.

The workspace service handles JSON envelopes, timeouts and authenticated HTTP requests. Read keys include the current account and the request path. Queries use a 15-second freshness window and no automatic retries. Dashboard requests run in parallel. List filters and pagination use URL parameters. The protected GET /api/auth/assignees directory returns at most 500 active engineers or administrators, with only ID and display name.

The create route uses React Hook Form, Zod and the API's pure priority function. The workbench captures the record version when an editor opens. A stale write refetches the record, retains the draft and asks the operator to review and resubmit. The UI applies the returned record and invalidates related queries after confirmation. The backend enforces role and lifecycle rules.
