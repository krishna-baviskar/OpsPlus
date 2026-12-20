# Demonstration guide

[Watch the captioned 3:50 recording](opsplus-demo.mp4). It combines Chrome screencast segments with stills from the same local test. Captions explain the actions. The data is synthetic. No live GitHub delivery or public availability is implied.

| Time | Demonstration                                                                                                                    |
| ---- | -------------------------------------------------------------------------------------------------------------------------------- |
| 0:00 | Sign in, inspect dashboard counts and open the incident explorer.                                                                |
| 0:30 | Report a missing checkout receipt. Select impact and urgency, assign the investigation and record a note.                        |
| 1:10 | Inspect the proposed resolution and the locally signed GitHub issue. Explain the repository and issue ID constraint.             |
| 1:40 | Register a fixture endpoint. Four controlled failures create one outage. Inspect both SLA targets and the recovery notification. |
| 2:20 | Confirm healthy service state, then resolve the open incident.                                                                   |
| 2:40 | Show the review queue, rejected manual fix, retest and separate reviewer closing the monitored incident.                         |
| 3:20 | Inspect closure, test database interruption and mobile dashboard.                                                                |

## Read-only local evaluation

Use Node.js 26, Docker Compose and Git. Local verification used Node.js 26.5.0. Keep `MONGO_TEST_PORT=27019` for this launcher even if you remap the Compose port for other tasks. From the root in PowerShell run the following once. The generator creates a private random password and refuses to overwrite an existing file. Skip that line if .env.demo.local already exists.

```powershell
npm.cmd ci
npm.cmd run env:init
npm.cmd run docker:test:up
node -e "require('node:fs').writeFileSync('.env.demo.local','OPSPLUS_DEMO_PASSWORD='+require('node:crypto').randomBytes(30).toString('hex'),{flag:'wx',mode:384})"
npm.cmd run demo -- --database=opsplus_demo
```

Open [local sign-in](http://127.0.0.1:5197/login). The viewer email is viewer@demo.example.test. Read the password privately from .env.demo.local. Keep that ignored file outside recordings and submissions. The API listens on loopback port 4097. Only the synthetic opsplus_demo namespace on the test engine at port 27019 is accepted. Keep this local environment private. Stop it with Ctrl+C.

The launcher seeds three labeled reports. Repeated runs leave existing account passwords and reports intact. For role exercises set OPSPLUS_DEMO_ROLE to ENGINEER, REVIEWER or ADMIN and supply a separate private OPSPLUS_DEMO_PASSWORD in the process environment. Run `npm run seed:demo -- --database=opsplus_demo` for each role. Addresses use lowercase role names at demo.example.test. Use separate browser profiles. The demo launcher enables neither external ingestion nor a monitoring worker.

## Authenticated engineer and reviewer workflow

The default viewer sandbox shows synthetic data with read-only access. To investigate, assign or resolve an incident, use an authenticated engineer or administrator. Use a separate authenticated reviewer to verify and close it. See the [development account setup](setup.md#development-accounts). The automated journey below creates its own temporary accounts.

## Reproduce the full journey

With Chrome installed, reserve the test engine and ports 4098 and 5198 for `npm run test:release`. This creates a fresh short-lived fixture, signs a local issue event, simulates check results, exercises an actual test database restart and verifies an isolated restore. It temporarily interrupts any viewer sharing the test engine. The optional --capture flag refreshes release screenshots and writes intermediate frames under .npm-cache. Verify captures before sharing them.

The published recording illustrates the local workflow. The newer candidate's 122-test rerun, initial timeout, and publication status are recorded in the [release verification record](release-verification.md).
