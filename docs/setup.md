# Windows setup

Install or open Docker Desktop with the Linux engine and verify Node.js, npm, Git and Docker.

```powershell
node --version
npm.cmd --version
git --version
docker version
docker compose version
```

If Docker is unavailable on PATH, locate Docker Desktop's installation and prepend its resources/bin directory for the current PowerShell session. For the per-user location observed here:

```powershell
$env:Path = "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin;$env:Path"
```

From the repository root:

```powershell
npm.cmd ci
npm.cmd run env:init
docker compose config --quiet
npm.cmd run docker:up
npm.cmd run dev
```

Check the service from another terminal:

```powershell
Invoke-RestMethod http://127.0.0.1:4000/api/health
Invoke-RestMethod http://127.0.0.1:4000/api/ready
Invoke-RestMethod http://localhost:5173/api/health
```

Open http://localhost:5173. When entering credentials manually, use the example files as templates and URL-encode each MongoDB URI credential component. If a port is busy, inspect listeners with Get-NetTCPConnection and synchronize the applicable Compose mapping, API environment, Vite proxy and CORS origin. A startup database error usually means the development service is down, unhealthy, or configured with credentials different from the ones that initialized its volume.
