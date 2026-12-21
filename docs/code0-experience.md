# AI development experience with Code0

[Back to OpsPlus](../README.md) · [Original review and screenshot](codezero-review-1.md#chat-evidence) · [Implementation and tests](codezero-review-1-follow-up.md)

I used the **Code0 extension in VS Code** throughout OpsPlus development, especially when reviewing code, debugging behaviour across components and deciding how to resolve issues. My most useful prompt asked Code0 to trace a report through the application, refer to actual files and functions, and explain why each proposed change mattered. I asked for a read-only review first so I could check its reasoning before changing a working system.

## Five specific tasks

These are five tasks within the documented review. They share one original chat record. The follow-up implementation and regression testing were performed separately with Codex.

### 1. Trace an incident through the application

I asked Code0 to follow a report from the React form through Express authentication, validation and MongoDB persistence, then explain how the worker could update the same record. This gave me a practical starting point for debugging. For a missing timeline event, I could compare the check history, incident activity and pending worker sample instead of starting with the dashboard.

### 2. Debug a lost recovery event

Code0 identified a failure path where a worker could save a successful check, try to append a recovery event and clear the pending sample even when the incident update matched no document. The original behaviour was reproduced in a regression test. The fix distinguishes an applied update, a duplicate, an intentional skip and a conflict that needs another attempt.

For example, if an engineer saves a note between the worker reading the incident and writing the recovery event, the incident version changes. The worker retains the pending sample when that conflict is retryable. On retry the event ID protects against adding the same entry twice.

### 3. Review the boundary between API routes and worker scheduling

I used Code0 to identify where HTTP routes knew about internal scheduling details. Both the API and worker also initialized the incident counter. The follow-up moved scheduling changes, persistence and history retrieval into the monitoring engine and shared initialization. Routes still validate requests and enforce permissions. This gave me one place to check scheduling behaviour when investigating delayed service checks.

### 4. Resolve a mismatch between the interface and the API

Code0 flagged an action that the API allowed but the interface hid. A resolving administrator could return a report to investigation with a reason. The interface also hid this option when preventing self-verification. The follow-up used server-provided actions in the UI and retained server-side enforcement. I could now check the two outcomes independently. The administrator could send the work back, and a different person still had to approve it.

### 5. Evaluate a proposed dependency removal

Code0 questioned the direct Ajv development dependency because the application did not import it directly. I checked the dependency history before accepting that suggestion. The form resolver's peer dependency and an earlier invalid npm dependency tree explained why it was present. We kept Ajv and avoided an unnecessary lockfile change.

## How I evaluated the suggestions

| Check | Evidence I looked for |
| --- | --- |
| Can I reproduce the problem? | Existing behaviour, a failing test or a difference between the API and interface |
| Does the proposed fix preserve the rules? | A different reviewer must verify, role checks remain on the API, and a retry cannot duplicate an event |
| Will it survive a restart? | Reopen the stored pending sample from another engine and check the incident timeline |
| Can the change ship with the rest of the app? | Type checks, lint, unit and database tests, builds and browser workflows |

The [original transcript](codezero-review-1.md) captures the Code0 findings. The [correction report](codezero-review-1-follow-up.md) records the code changes, retained safeguards and results from that review cycle. The later [reliability tests](code0-activity-3-report.md) and [frontend follow-up](code0-reliability-frontend-follow-up.md) document additional work and identify the evidence available for each activity.

The main lesson I took from Code0 was to follow the consequences of an operation. A successful monitoring check and a saved incident event are two different outcomes. Checking both gave me a regression test that a successful HTTP response alone could never provide.

