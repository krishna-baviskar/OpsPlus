# In-app notifications

The worker reconciles incident activity from the last 30 days for active administrators, the current assignee and reporter. It skips private work notes. Each notification carries an incident link, event label, timestamp and per-user read state. Unique user and event keys and insert-only upserts preserve read state during retries. A reassignment can deliver earlier events to the new assignee. Delivery is eventually consistent. Requests scope listing, counts and read operations to the authenticated user. The inbox displays the newest 50 entries.
