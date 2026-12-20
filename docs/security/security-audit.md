# Phase 5 control review

The subsequent release review and corrections are recorded in the [release security follow-up](release-tls-follow-up.md).

| Priority | Change                                                                                                                      | Evidence                                                       | Remaining gate                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------- |
| P0       | Require production JWT configuration, distinct webhook secret, HTTPS origin, database TLS settings and restricted verbosity | Production configuration tests                                 | Validate deployment secrets and database permissions |
| P0       | Require verified TLS for probes, preserve allowlist and pinning                                                             | Destination policy unit tests and controlled browser transport | Operator-approved live endpoint run                  |
| P0       | Require matching incident before acknowledging duplicate processing, map conflicting reopen to 409                          | MongoDB concurrency suite                                      | Independent review of failure paths                  |
| P1       | Bound HTTP intake, pool waits and worker retries                                                                            | Outage and heartbeat recovery                                  | Sustained-load and replica testing                   |
| P1       | Correlate safe logs, retain UI data after refresh failure                                                                   | Log regression test and Chrome workflow                        | Central log retention configuration                  |

These priorities describe implementation work. Independent security testing and dependency advisory review are outstanding. See the [threat model](threat-model.md), [identity review](auth-review.md) and [API record](api-security.md).
