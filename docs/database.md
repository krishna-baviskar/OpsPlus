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

Future collections include User, RepositoryConnection, Incident, IncidentActivity, VerificationRecord and WebhookDelivery. A unique compound index for repository identity and GitHub issue identity will enforce duplicate prevention.
