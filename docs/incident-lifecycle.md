# Incident lifecycle

| Current     | Next        | Requirements                                                                                                                             |
| ----------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| NEW         | IN_PROGRESS | ADMIN or eligible ENGINEER. Records first response and actor.                                                                            |
| NEW         | CANCELED    | ADMIN and cancellation reason.                                                                                                           |
| IN_PROGRESS | ON_HOLD     | ADMIN or eligible ENGINEER and hold reason.                                                                                              |
| ON_HOLD     | IN_PROGRESS | ADMIN or eligible ENGINEER resumes investigation.                                                                                        |
| IN_PROGRESS | RESOLVED    | ADMIN or eligible ENGINEER provides resolution code and notes. The API records resolver and time.                                        |
| RESOLVED    | VERIFIED    | ADMIN or REVIEWER other than the resolver submits passing evidence through the verification endpoint.                                    |
| RESOLVED    | IN_PROGRESS | ADMIN or REVIEWER submits failing evidence through verification, or explicitly rejects the resolution with a reason through transitions. |
| VERIFIED    | CLOSED      | ADMIN or REVIEWER. Verification remains in the record.                                                                                   |
| CLOSED      | IN_PROGRESS | ADMIN and reopening reason. The previous cycle remains in the timeline.                                                                  |
| CANCELED    | Terminal    | No normal status transitions.                                                                                                            |

An engineer can investigate an unassigned incident or an incident assigned to that engineer. VIEWER can read incident details and lists. Internal notes are available only in the authorised audit route.

Resolution marks verification pending. A review requires the method, test performed, expected and actual results, and outcome. Supporting references are bounded strings. The API records the reviewer and time. A failed review returns the incident to investigation and keeps the evidence in its timeline when the next resolution starts.

Each change uses the current client-visible version and status. A stale operation receives HTTP 409. The server updates state, timestamps, version and audit history together. Reopening preserves the original creation time and past resolution and verification records.

## Priority

| Impact / urgency | High | Medium | Low |
| ---------------- | ---- | ------ | --- |
| High             | P1   | P2     | P3  |
| Medium           | P2   | P3     | P4  |
| Low              | P3   | P4     | P4  |

GitHub priority labels map both dimensions to high (`critical` or `high-priority`), medium (`medium-priority`) or low (`low-priority`). Missing or conflicting recognized levels use medium. Unknown labels have no priority effect.
