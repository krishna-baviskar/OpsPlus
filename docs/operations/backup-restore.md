# Isolated logical restore drill

Use Docker Compose, the configured local test credentials, Chrome and Node. Reserve the test engine for this drill. The release test briefly interrupts mongodb-test. It requires the standard isolated Docker configuration on 27019.

```powershell
npm.cmd run docker:test:up
docker compose --profile test exec -T mongodb-test mongodump --version
docker compose --profile test exec -T mongodb-test mongorestore --version
npm.cmd run test:release
```

The runner verifies the random source namespace, creates a separate random restore name and checks that it is empty. In the test container mongodump writes a compressed temporary archive. Mongorestore remaps only that source namespace into the new target and stops on error. The archive is removed on shell exit. Successful verification removes the disposable restored collections. The normal browser cleanup removes its own fixtures. A failed verification may leave the random restore target for diagnosis.

The completed drill compared counts, representative documents and index definitions for 44 incidents, four users, one counter, one monitor, nine checks, 15 notifications and one heartbeat. It verified the closed monitoring incident and its related monitor and checks. Both named Docker volumes were retained.

This exercise uses quiescent synthetic data. Production recovery requires access-controlled encrypted storage, a retention schedule, a consistent snapshot strategy and rehearsed cutover. Point-in-time recovery and production recovery objectives remain pending.
