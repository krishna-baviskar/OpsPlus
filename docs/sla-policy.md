# Continuous SLA targets

All elapsed times use UTC instants from incident creation, including time on hold. Response ends on first human investigation. Resolution uses the first RESOLVED activity even after reopening. Verification remains independent. Cancellation removes the obligation. Reopening retains the original cycle.

| Priority | Response | Resolution |
| -------- | -------- | ---------- |
| P1       | 5 min    | 1 h        |
| P2       | 15 min   | 4 h        |
| P3       | 1 h      | 24 h       |
| P4       | 4 h      | 72 h       |

The final 20% of each open target is at risk. Passing the deadline creates a breach. The worker records each observed stage once per incident and target using a conditional versioned activity update. The UI polls every 15 seconds and derives remaining time from absolute deadlines. Client clock skew can affect local countdowns. The API computes status.
