# OpsPlus user handbook

[Documentation](README.md) · [Video transcript](demo-transcript.md) · [Fix a problem](troubleshooting.md)

## Join a workspace

**Invited?** Open the newest private invitation in the browser you want to use. Check the organisation, role and project list. Choose the provider account with the invited verified email, or register and sign in with that address. Confirm acceptance if the invitation page asks you to. If you are signed in with another email, sign out and reopen the link. You do not need to create a second organisation.

**Starting a team?** Choose Create Account. Sign in after registering, choose an organisation name and identifier, create a first project and invite collaborators. You may skip GitHub during setup. Keep identifiers stable and free of confidential information because they appear in links.

**Exploring?** The public landing page has interactive simulations, a recorded tour and a screen gallery. The simulations reset on refresh and cannot modify your workspace. For persistent sample incidents use the [viewer sandbox](demonstration-guide.md).

### Protect your account

- **Email and password** requires a password of at least 12 characters. Choose a private question and store the recovery key separately from the answer. You can sign in after registration without configuring a mail server.
- **Google or GitHub** requires a verified provider email. On a matching existing account, use an existing method and explicitly confirm the pending connection in **My profile → Connected Accounts** within ten minutes. Start again if the offer expires.
- **Change a sign-in method** within five minutes of signing in. Set a password in Connected Accounts for a social-only account. Use Password to replace an existing one. Disconnecting a provider signs you out. Always leave a working method connected.
- **Forgot password** uses your account email, recovery key, security answer and new password. Save the replacement key. Updating the question also changes the key. If another method still works, sign in with it before making changes. [Recovery details](collaboration.md)
- **Reloading** restores the current tab while its session remains valid. The original 15-minute expiry still applies. A second tab may require its own sign-in. For independent review, use a different person and browser profile.

[Desktop sign-in](screenshots/oauth/login-1440.png) · [Mobile registration](screenshots/oauth/register-390.png) · [Connected Accounts](screenshots/oauth/connected.png)

## Manage organisations and projects

| Screen | Use it to | Check before leaving |
| --- | --- | --- |
| Organisation settings | Maintain the name, description, site, size and logo | Reopen settings and confirm the saved values |
| Team | Invite members, edit access and inspect project roles | Check both the organisation role and each project grant |
| Invitations | Review pending access and resend or revoke when authorized | Use the latest private link only |
| Projects | Create, choose or archive a project | Confirm the project name in the workspace before writing |
| Project settings | Maintain membership, repository connections and synchronization rules | Review failed connections individually |
| My profile | Change your name, inspect memberships and manage sign-in | Sign in again when prompted |

An organisation can contain multiple independent projects. Use separate projects when teams need different access, reporting or issue policies. A project can connect several repositories. An individual repository can be reserved for just one project. Members see only their explicit grants. Use **All Projects** for a consolidated view, then select a specific project to change settings or publish.

Example team arrangement: give a checkout engineer the Engineer role in Payments, a tester the Reviewer role and a stakeholder Viewer access. Grant a second project separately. Removing access to Payments should not require removing the user from every other organisation.

## Work with GitHub

### Connect and import

1. In **Projects → New Project**, enter the name and owner, then open the GitHub step. For an existing project open **Settings → GitHub**.
2. Paste a URL such as `https://github.com/owner/checkout.git` on its own line. Paste additional URLs on separate lines. Authorize the App in GitHub, return to OpsPlus and choose the matching repositories. The URL alone cannot grant access.
3. Review import filters and the team, then finish creation. For another repository on an existing project choose **Add another repository**. If a connection fails, the project can still exist.
4. Open the repository card. **Sync now** requests an import. **Refresh metadata** updates repository information. Read the latest successful time, count and history. Avoid repeatedly reconnecting a queued repository.
5. Open **View GitHub issues**. Clear filters, search by title and check the source link. If an imported issue is unlinked, use the available conversion action or link the existing incident. A historical issue's state does not establish verification.

![Repository installation selection with test data](screenshots/workflows/connect.png)

### Publish and edit

From **Create incident**, choose **Also create an issue on GitHub**. Select a connected repository and review the public title and description. Check labels, assignees and milestone, then approve the preview. After saving, look for the issue number on the incident. A pending incident can exist before GitHub responds.

| Information | Appropriate location |
| --- | --- |
| Symptom, affected release and safe reproduction steps | Public issue fields after review |
| Customer identifiers, private investigation, internal links | Keep out of GitHub. Use authorized internal records and minimize personal data |
| Passwords, API tokens and recovery keys | Never include them in incidents, comments or screenshots |
| Public progress update | Dedicated public GitHub comment action |
| Resolution and test evidence | OpsPlus resolution and verification forms |

A public comment is posted by the GitHub App. OpsPlus retains operator attribution. Use the linked incident to edit shared fields or manage your own published comments when permitted. On a conflict, compare the latest remote and local changes. An administrator can accept GitHub's version or submit a reviewed merge. Unlinking does not delete the GitHub issue. [Worker and conflict recovery](github-bridge.md)

## Handle an incident

### 1. Triage

Look at **Dashboard** for incident counts and recent activity. Use **All incidents** to search for an existing incident number or symptom. Narrow the scope by project and available filters. **My work** helps engineers identify assigned work. Check the source and timeline before making a new report.

![Dashboard with synthetic records](screenshots/workflows/dashboard.png)

### 2. Report and investigate

Select **Create incident**, describe the user-visible symptom, add reproduction details and choose the service, category, environment, impact and urgency. For example, a purchase succeeds in production but no confirmation arrives. If impact is 1 and urgency is 2, the initial priority is P2. Its targets are a 15-minute response and four-hour resolution.

Assign the appropriate engineer or group, then **Start investigation**. Record what was tested, the result and the next step in a private work note. Use **On hold** only with a reason and a plan to resume. SLA clocks keep running. If another person edits the same incident, load their changes and reconcile the draft before saving again.

### 3. Resolve and verify

The resolver records a resolution code and notes with the cause, change and a repeatable test. A different eligible reviewer opens **Verification centre** and chooses **Review resolution**.

| Evidence | Example for the receipt incident |
| --- | --- |
| Test performed | Place one test order and observe its receipt |
| Expected | One receipt arrives for the completed order |
| Actual | The first run produced no receipt. After the fix one arrived |
| Supporting reference | A sanitized test-run identifier |
| Decision | Reject the failed run. Record the passing retest separately |

A failed review returns work to investigation. A passing review permits closure. An administrator can reopen with a reason. Canceling a new report is a separate terminal action. Closing GitHub or restoring an endpoint does not bypass this process. [Exact state rules](incident-lifecycle.md)

## Operate a service

1. Ask the operator to approve a public HTTPS health endpoint without credentials. In **Monitoring**, an administrator chooses **Register service**, supplies the approved URL, selects environment and criticality, and sets an owner group where appropriate.
2. Inspect the service's latest result and check history. Under the defaults, three consecutive failures mark it down. An existing active incident collects correlated evidence instead of producing a new report for every failed check.
3. Open **Service levels** to compare response and resolution. The final fifth of each open target is at risk. Open **Notifications** for event links. Marking a message read changes your inbox only.
4. Two consecutive successes restore health under the default policy. Inspect the recovery event, test the customer-facing operation, then resolve and verify separately.

[Check history](screenshots/workflows/monitoring.png) · [SLA view](screenshots/workflows/slas.png) · [Inbox](screenshots/workflows/notifications.png) · [Mobile dashboard](screenshots/workflows/mobile.png)

## Find help and policies

On a phone, open navigation to switch projects, search or reach filters. The theme switch changes appearance. The sign-in page links to Infrastructure status. Public [Privacy Policy](https://opspluse.vercel.app/privacy) and [Terms of Service](https://opspluse.vercel.app/terms) pages are also available from the site footer. For a failed request, start with the [troubleshooting table](troubleshooting.md).

