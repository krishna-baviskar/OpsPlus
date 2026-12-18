# Approved endpoints

Set MONITOR_URLS in apps/api/.env to a comma-separated list of exact HTTPS URLs controlled by the operator. Include the path and omit whitespace. Restart the API and worker after changes. An empty list denies all checks. Use public endpoints with ordinary DNS names and paths free from secrets. Registration requires ADMIN. Port 443 is implicit. Explicit ports, credentials, queries, fragments, IP literals, IPv6 and redirects are unsupported.

The worker resolves A records on each check, requires every returned IPv4 address to pass the public-address policy and connects to the selected numeric address. TLS server name and Host use the approved hostname. The request has a deadline, a 16 KiB header limit and no forwarded credentials. Processing ends at headers. Restrict production egress independently. Review allowlist changes before restarting because blocked probes count as failures.
