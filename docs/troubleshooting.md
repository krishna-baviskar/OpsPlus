# OpsPlus troubleshooting

[User handbook](handbook.md) · [Operator runbook](runbook.md) · [Documentation index](README.md)

## First checks

1. Identify the organisation, project, signed-in account and page. If others can see a record, compare grants and filters first.
2. Check [Infrastructure status](https://opspluse.vercel.app/system/status). Note the time, status code and request ID if available.
3. For a slow read, wait for automatic recovery and retry once. For a write, reopen the affected record or search for it first. A lost response can follow a successful save.
4. Never post a raw callback URL, invitation, token, private key, connection string, cookie, security answer or recovery key. Redact customer data and query parameters.

## Sign-in and invitations

| Symptom | What to do | What confirms recovery |
| --- | --- | --- |
| Password rejected | Check the address. A social-only account needs its original provider until a password is set | My profile shows the expected identity |
| Provider button unavailable | Wait for the availability request. Check [/api/auth/providers](https://opspluse.vercel.app/api/auth/providers). The operator should check all three settings for that provider in the API deployment | The provider is enabled and its consent screen opens |
| Redirect mismatch | Compare provider registration with the [callback table](runbook.md#configure-integrations). Check scheme, host, path and trailing slash | Consent returns to the same deployment |
| Authorization expired or invalid | Restart from sign-in in the same tab, allow first-party cookies and avoid reusing browser history callbacks | A new authorization completes |
| No verified email | Verify an address with the provider. For GitHub, confirm access to the account email scope | The provider supplies a verified address |
| Existing account detected | Use an existing sign-in method, open Connected Accounts and confirm within ten minutes | Both methods reach the same memberships |
| Cannot link or disconnect | Sign in again and act within five minutes. Use a matching email. Set another usable method before removing the last one | The method list updates after a fresh sign-in |
| Sign-in disappears after reload | Check session age, same-tab storage, cookies and same-origin API routing. Password changes and unlinking invalidate sessions | Reload in the original tab during the 15-minute lifetime |
| Cannot recover password | Use the latest key and private answer. Try a connected provider if available. Without a valid method, contact your operator. Never send them the key or answer | A new password works and the old key is retired |
| Invitation fails | Check the exact invited email, expiry, revocation and newest link. Ask the inviter to review project availability and resend privately | The intended workspace appears without creating another organisation |
| Invitation email never arrives | Ask the inviter to check delivery status and mail configuration. With delivery disabled, share the generated invitation privately | The recipient can preview the intended organisation and role |

## Workspace and incident actions

| Symptom | Safe next step |
| --- | --- |
| Empty project or missing menu | Check the switcher, remove filters and compare grants with Team. Return to the intended organisation before creating records |
| Cannot investigate or resolve | Check status and assignment. An engineer normally works on unassigned or personally assigned incidents |
| Cannot verify | Confirm the record is resolved and a different eligible reviewer is signed in |
| Another user changed the record | Preserve your draft. Refresh the latest version, compare changes and submit once. Do not overwrite the other person's work |
| SLA still running | Check the target. Response ends at first investigation, resolution at first resolution. A hold does not pause either clock |
| Inbox seems stale | Check the current account, event eligibility and worker heartbeat. The inbox shows recent entries and excludes private notes |
| A healthy endpoint still has a ticket | Read the recovery evidence, retest the customer workflow and follow the review process |

## GitHub

| Symptom | Inspect | Recovery |
| --- | --- | --- |
| Signed in through GitHub but no issues | Project settings and installation | Connect the repository separately. GitHub login provides identity only |
| Repository absent from picker | Selected installation, repository owner, human admin access and repository grant | Update the grant, authorize the correct installation and refresh the list |
| Already connected or reserved | Existing project cards and immutable repository ID | Use the owning project. Verify ownership before disconnecting anything |
| Queued, zero processed | Last success, history, worker heartbeat and database selection | Start the separate worker, verify API and worker share a database and observe the next run |
| Sync finished, no incident | Check GitHub Issues first, then filters, import date bounds, labels and project rules | Convert an eligible unlinked issue or link an existing incident |
| Read works, publication fails | Issues write permission, installation approval, project policy and current role | Approve updated permissions, reload options and review the draft again |
| Access check failed or key parse failed | Sanitized verification stage and GITHUB_APP_PRIVATE_KEY in both runtimes | Verify the complete App key formatting and associated App ID privately. Keep OAuth credentials separate |
| Webhook missing | App delivery status, signed endpoint, subscriptions and selected repository | Fix the cause, redeliver the event and check the existing link before creating anything |
| Conflict | Compare the common base, local draft and current remote fields | Ask an administrator to accept remote or submit a reviewed merge |
| Timed-out publication | Look for an existing issue or App comment and the operation correlation ID | Let the worker reconcile. Do not repeat an ambiguous create. Escalate if no unique match is found |
| Closed remotely, still open locally | Check OpsPlus verification and closure | Follow independent review. External closure cannot approve work |

## HTTP and runtime failures

| Result | Interpretation and next check |
| --- | --- |
| 400 or 422 | Check validation messages, project identifiers, URL format and allowed options |
| 401 | Session missing, expired or invalid. Sign in again |
| 403 | Verify role, organisation, project membership or recent authentication |
| 404 | Check the path and current scope. Do not assume a record was deleted |
| 409 | Reload the current version or check an existing unique link before resubmitting |
| 429 | Wait for the retry interval. Avoid repeated clicks or concurrent requests |
| 500 or invocation failure | Check the API build and Node entry point. Run the [handler smoke test](runbook.md#verify-a-release) |
| Health succeeds, readiness returns 503 | The process answers but initialization or database access is unavailable. Inspect sanitized stage, exception class and field names before changing configuration |
| 502, 504 or client timeout | Compare request IDs, API timings and worker or database status. Check whether the write took effect first |

For a fast repeat 503, inspect `api.initialization.failure` and its **stage** before assuming a network timeout. A configuration error can occur before any MongoDB connection attempt. Verify variable presence and format in the affected runtime. For database errors check cluster status, user privileges, database name, network access, DNS and TLS trust. Keep certificate validation enabled.

For slow login compare browser network time, cold and warm readiness, authentication timings, directory loading and dashboard requests. Check the actual database and function regions before moving services. An isolated slow measurement does not establish a regional problem.

## Report an unresolved issue

Use the [issue tracker](https://github.com/krishna-baviskar/OpsPlus/issues/new) for public, non-sensitive bugs. For account or customer matters contact the organisation operator privately.

```text
Page and action
Build or commit
Browser, viewport and theme
Approximate time in UTC
Role and project scope without private identifiers
Steps to reproduce
Expected result
Actual result and HTTP status
Sanitized request ID
Whether the record exists after refresh
```

