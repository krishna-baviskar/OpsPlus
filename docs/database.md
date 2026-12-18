# MongoDB

Compose creates a private default network and two authenticated mongo:8.0 containers. Host connections use 127.0.0.1, and future containers on the same network can use the respective Compose service DNS names. Each instance mounts its own named volume under /data/db. The image applies initialization credentials on first use of an empty volume. Update users deliberately if credentials need rotation after initialization.

```powershell
docker compose config --quiet
docker compose up -d mongodb
docker compose --profile test up -d
docker compose ps
docker compose logs mongodb --tail 100
docker compose stop
docker compose --profile test down
```

Full docker compose config output can include credentials. The quiet form validates configuration. The test script starts only mongodb-test and waits for its authenticated health check.

Open an authenticated shell and run a ping:

```powershell
docker compose exec mongodb sh -c 'exec mongosh --host 127.0.0.1 --authenticationDatabase admin -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" opsplus_dev'
```

```javascript
db.runCommand({ ping: 1 })
```

The API waits for its first connection before it accepts HTTP traffic. Startup fails after bounded server selection when MongoDB is unavailable. After startup, a bounded live ping drives readiness. The running API can recover through the driver's reconnection behavior. SIGINT and SIGTERM close HTTP and MongoDB with a ten-second shutdown deadline.

## Phase 2 collections

| Collection       | Purpose                                                                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| users            | Normalized unique email, salted scrypt hash, role, activation and token version                                                         |
| incidents        | Immutable number and source, ownership and user references, status/version, priority, timestamps, resolution, verification and activity |
| incidentcounters | Singleton incident sequence incremented atomically with `$inc`                                                                          |

On startup with incident routes enabled, the API initializes collections and indexes before listening. Incident numbers use `OPS-` plus six-digit minimum padding. Failed writes and duplicate races can leave sequence gaps. Manual incidents omit GitHub metadata. The GitHub partial unique compound index includes numeric repository and issue IDs. Listing indexes cover status, priority, assignment, source and time. Title search uses a text index.

An incident's state, version, associated details and audit event use one conditional document update. No replica-set transaction is required. The sequence increment and incident insert are separate writes. GitHub concurrent duplicate insertions resolve via the unique index and a canonical read. Audit events are immutable through the API. An atomic limit of 200 audit entries per incident protects the document size; reaching it rejects further mutations with HTTP 409 until an archival strategy is available.

Tests use the isolated Compose service on port 27019. Phase 2 fixtures use temporary logical databases inside that service and remove only their generated collections.

## Phase 4 service monitoring

Monitors index unique endpointUrl and enabled/next. Checks index unique sample ID and service/time with a 30-day TTL. Heartbeats expire after five minutes. Notifications index user/read/time and unique user/key. Incident indexes enforce [outage correlation](incident-correlation.md).
