# Assessment evidence

| Criterion                   | Weight | Evidence                                                                                                                                                                                                                             |
| --------------------------- | -----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Technical implementation    |    25% | [Architecture](release-diagrams.md), [API](api-reference.md), [monitoring](monitoring-architecture.md)                                                                                                                               |
| Quality and maintainability |    20% | [TypeScript workspaces](../package.json), [CI](../.github/workflows/ci.yml), [operations](operations/incident-runbook.md)                                                                                                            |
| Problem solving             |    15% | [Correlation](incident-correlation.md), [concurrency](reliability/concurrency-review.md), [restore](operations/backup-restore.md)                                                                                                    |
| AI tool usage               |    15% | [Code0 activity log](code0-experience.md). Activity 1 has supplied transcript and screenshot evidence. Remaining genuine evidence is pending.                                                                                        |
| Functionality and testing   |    10% | [Release verification](release-verification.md). The newer local candidate passed 122 tests on rerun with 86.84% API line coverage.                                                                                                  |
| GitHub and documentation    |    10% | [Public main](https://github.com/krishna-baviskar/OpsPlus/tree/2f05bd8) and [passing hosted CI](https://github.com/krishna-baviskar/OpsPlus/actions/runs/50478352386) cover `2f05bd8`. The newer local candidate awaits publication. |
| Independent understanding   |     5% | [Engineering questions](interview-guide.md). Applicant discussion pending.                                                                                                                                                           |

Weights come from the supplied rubric. The evaluator assigns scores.
