# OpsPlus diagrams

## Runtime

```mermaid
flowchart LR
  Browser[React] --> Express
  GitHub -->|Signed issues| Express
  Express --> Engine[Incident engine]
  Engine --> MongoDB
  Worker -->|Approved HTTPS| Service
  Worker -->|Leases and history| MongoDB
  Worker -->|Shared incident model| MongoDB
  Worker --> SLA --> MongoDB
  Worker --> Notifications --> MongoDB
  Express -->|Read models| MongoDB
```

## GitHub ingestion

```mermaid
sequenceDiagram
  participant G as Issue sender
  participant E as Express
  participant M as MongoDB
  G->>E: Signed raw JSON
  E->>E: Verify signature, repository and issue
  E->>M: Find or insert unique repository and issue pair
  M-->>E: Canonical incident
  E-->>G: Created or existing
  Browser->>E: Refresh incident list
  E-->>Browser: Persisted incident
```

## Monitoring

```mermaid
sequenceDiagram
  Worker->>MongoDB: Claim due service
  Worker->>Service: Approved HTTPS GET
  Service-->>Worker: Response or timeout
  Worker->>MongoDB: Verify lease and store classified sample
  Worker->>MongoDB: Upsert history and correlate threshold crossing
  Worker->>MongoDB: Reconcile activity and notifications
  Reviewer->>API: Verify resolution with evidence
```

## Lifecycle

```mermaid
stateDiagram-v2
  [*] --> NEW
  NEW --> CANCELED
  NEW --> IN_PROGRESS
  IN_PROGRESS --> ON_HOLD
  ON_HOLD --> IN_PROGRESS
  IN_PROGRESS --> RESOLVED
  RESOLVED --> IN_PROGRESS: Rejected
  RESOLVED --> VERIFIED: Independent evidence
  VERIFIED --> CLOSED
  CLOSED --> IN_PROGRESS: Admin reopens
```

## Database

```mermaid
erDiagram
  USERS ||--o{ NOTIFICATIONS : receives
  INCIDENTS ||--o{ NOTIFICATIONS : generates
  USERS o|--o{ INCIDENTS : assigned
  MONITORS o|--o{ INCIDENTS : triggers
  MONITORS ||--o{ CHECKS : produces
  INCIDENTCOUNTERS ||--o{ INCIDENTS : numbers
```

Activity is embedded in each incident. Heartbeats use an independent TTL collection.

## Deployment proposal

```mermaid
flowchart LR
  UI[Render static site] -->|HTTPS| API[Render web service]
  API -->|TLS| Atlas[(MongoDB Atlas)]
  Worker[Render background worker] -->|TLS| Atlas
  Worker -->|HTTPS| Approved[Approved destinations]
```

The local runtime is verified. The [hosted topology](operations/release-deployment.md) awaits approval.
