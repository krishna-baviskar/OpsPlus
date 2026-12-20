# Windows setup

Install Node.js 26, npm, Git and Docker Desktop with the Linux engine. The release checks used Node.js 26.5.0 and npm 11.17.0.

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

Development MongoDB defaults to port 27018. The isolated test engine defaults to port 27019. Keep `MONGO_TEST_PORT=27019` for the viewer launcher, which requires `127.0.0.1:27019` even though Compose supports remapping. Use the viewer sandbox for read-only synthetic records. Use the authenticated development workflow below for write actions and separate reviewer verification.

## Development accounts

Run `npm.cmd run env:init` to generate a local JWT signing key if yours is missing. Restart the API after adding secrets. With development MongoDB running, create an administrator using an interactive masked password. The password must be at least 14 characters.

```powershell
$env:OPSPLUS_SEED_NAME = 'Development Administrator'
$env:OPSPLUS_SEED_EMAIL = 'admin@example.test'
$accountPassword = Read-Host 'Set a development password' -AsSecureString
$env:OPSPLUS_SEED_PASSWORD = [System.Net.NetworkCredential]::new('', $accountPassword).Password
try { npm.cmd run seed:admin }
finally {
  Remove-Item Env:OPSPLUS_SEED_PASSWORD, Env:OPSPLUS_SEED_EMAIL, Env:OPSPLUS_SEED_NAME
  $accountPassword.Dispose()
}
```

For a separate reviewer, repeat with an independent account and run `npm.cmd run seed:reviewer`. Both bootstrap commands preserve existing accounts and are restricted to local development configuration targeting `opsplus_dev`. Use the administrator to resolve and the reviewer to verify and close. See the [API reference](api-reference.md).

See the [release verification record](release-verification.md) for test results, the published revision and publication status.
