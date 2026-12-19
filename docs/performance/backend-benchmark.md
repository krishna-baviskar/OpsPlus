# Local API measurements

Run `npm run test:release` with the isolated Docker profile up, Chrome installed and ports 4098 and 5198 free. The runner uses Node fetch, four concurrent clients and synthetic records. Windows, i5-12450HX, Node 26.5.0, Docker Engine 29.10.2 and MongoDB 8.0 were used. The release run served a Vite production build and a local test API. The table reports elapsed wall time per workload and nearest-rank request latency including response consumption.

| Workload | Calls | HTTP results | Duration ms | Calls/s | p50 ms | p95 ms | p99 ms |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| Health | 100 | 100 × 200 | 159 | 628.8 | 5.48 | 11.62 | 13.87 |
| Create | 40 | 40 × 201 | 504 | 79.3 | 45.39 | 76.65 | 87.06 |
| Filtered sorted list, four pages | 80 | 80 × 200 | 923 | 86.7 | 41.33 | 76.22 | 96.42 |
| Same-version transitions | 12 | 1 × 200, 11 × 409 | 133 | 90.5 | 35.17 | 71.22 | 71.22 |
| Signed issue replay | 12 | 12 × 200 | 101 | 119.1 | 24.79 | 47.75 | 47.75 |

There were 233 successful HTTP responses and 11 deliberate conflicts across 244 requests. Unexpected errors were 0%. Every created number was unique. The contested record contained one creation and one transition. Replays preserved one GitHub incident. The list and creation workloads had the highest p95 times. These short samples share a host with Docker and Chrome. They provide a local comparison point only. Production capacity and saturation remain unmeasured.
