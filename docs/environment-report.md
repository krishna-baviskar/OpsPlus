# Environment discovery

| Item                     | Observation                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| OS                       | Microsoft Windows NT 10.0.26300.0                                                        |
| Node.js                  | 26.5.0, verified with the local dependency suite                                         |
| npm                      | 11.17.0 via npm.cmd                                                                      |
| Git                      | 2.52.0.windows.1, existing main branch and configured author                             |
| Docker Desktop           | 4.103.0 with running desktop-linux engine via WSL 2                                      |
| Docker CLI               | 29.10.2                                                                                  |
| Docker Compose           | v5.8.1                                                                                   |
| Initial Docker resources | Engine reported zero containers and images. docker ps -a was empty.                      |
| Initial workspace        | Existing Git repository with tracked zero-byte 0.26.0 file, preserved. No listed remote. |
| Initial port scan        | No TCP listeners matched 27017, 27018, 27019, 4000 or 5173.                              |
| Selected ports           | Web 5173, API 4000, development MongoDB 27018, test MongoDB 27019                        |

PowerShell blocked npm.ps1 under the existing execution policy. npm.cmd worked without changing that policy. Docker was installed per-user and its CLI directory was missing from PATH. The installed CLI was found under the running Docker Desktop process directory and added to PATH for the verification process. No Docker CLI configuration was edited. The sandbox blocked initial registry access. npm installation succeeded with approved network access and a workspace cache.

The installed Node binary predates the Node 26 LTS launch. Local verification used that binary and CI selects the current Node 26 release. See [Node.js 26 LTS release announcement](https://nodejs.org/en/blog/release/v26.13.0/).
