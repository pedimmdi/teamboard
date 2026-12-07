# Deploy TeamBoard on one server

Use Docker Compose 2.24.4 or newer. Point a DNS name to this host, allow inbound TCP 80/443, and choose a private backup destination. Only Caddy publishes ports. It obtains and renews the public TLS certificate. PostgreSQL, Redis and the API use private Docker networks. Docker service names are stable across container recreation. The only configured subnet is the dedicated gateway/API network that Uvicorn trusts for peer addresses. Pick a different `TEAMBOARD_PROXY_CIDR` if it overlaps a local network.

## Configure and start

Copy `.env.example` to `.env.production` and restrict its permissions. Set `TEAMBOARD_SITE_ADDRESS` and `ALLOWED_HOSTS` to the same hostname. Set `FRONTEND_URL` to that exact HTTPS origin. Use a newly generated `SECRET_KEY` of at least 50 characters and an independent `POSTGRES_PASSWORD`. Set `DEBUG=False`, select `django.core.mail.backends.smtp.EmailBackend`, and supply the SMTP settings and authorized `DEFAULT_FROM_EMAIL`. Set `TEAMBOARD_IMAGE_TAG` to a unique release version. See [infrastructure](infrastructure.md) for the application queues and storage contract.

The single hostname serves the website, REST API, Django Admin, static assets and WebSockets. The backend image contains version-matched static assets. Caddy exposes only the public avatar prefixes under `/media/`. Avatar URLs are public to anyone with the URL. Chats and comment attachments are private, stored outside media, authorized per request and downloaded as attachments. Documents supported by uploads are PDF, UTF-8 CSV and TXT, PNG and JPEG. The file checks validate format markers and limits. Apply endpoint protection and an independent malware scanning policy if your operating environment requires it.

```sh
export APP_ENV_FILE=.env.production
docker compose --env-file "$APP_ENV_FILE" -f docker-compose.yml -f docker-compose.production.yml config --quiet
docker compose --env-file "$APP_ENV_FILE" -f docker-compose.yml -f docker-compose.production.yml build backend frontend gateway
docker compose --env-file "$APP_ENV_FILE" -f docker-compose.yml -f docker-compose.production.yml up -d --wait
```

The one-shot `migrate` service must succeed before the API starts. The API health check covers PostgreSQL and Redis. Check `docker compose ps -a` with the same files after every update, then test `/health/ready/`, `/admin/`, `/api/docs/`, the public blog, account verification email and a live chat over HTTPS. The Next.js production policy uses per-request script nonces and confines inline styles to element attributes. Django serves its own scripts and allows inline styles for Admin and API docs.

## MCP and licensed Persian fonts

To enable public MCP, set `TEAMBOARD_ENABLE_MCP=1`, `TEAMBOARD_MCP_ISSUER=https://your-host` and `TEAMBOARD_MCP_PUBLIC_URL=https://your-host/mcp`. Set `TEAMBOARD_MCP_ALLOWED_CALLBACKS` to a JSON object of exact verified redirect URLs and labels for dynamic registration. Discovery and transports use the same host as the website. `GET /mcp` serves the integration guide in browsers. Protocol requests go to Django's MCP ASGI wrapper. Check the [MCP guide](mcp-local.md) for scopes and supported clients, and verify consent, expiry and revocation on the chosen host.

Run Django management commands in the deployed profile with `docker compose exec backend /usr/local/bin/teamboard-production python manage.py <command>`, using the same Compose files and environment as startup.

Install the licensed archive with `python client/scripts/install-persian-font.py /path/to/IRANSansX.zip`. Copy the generated `client/public/fonts/iransansx` directory to a private server path and set `TEAMBOARD_IRANSANSX_DIR` to that absolute path. Add `-f docker-compose.fonts.yml` to the Compose commands everywhere you manage this stack. The frontend mounts the generated webfonts read-only and serves them to Persian readers. The licensed files stay outside Git and image layers. Deploy only the files and domains covered by your webfont license. The default installation uses Vazirmatn.

## Upgrade, backup and rollback

1. Back up PostgreSQL and all attachment volumes together before changing the version. Run `sh scripts/backup-production.sh /private/teamboard-backups` from the repository root. It stops services that can write, checks the database archive and file archive, writes checksums and restarts the stack. On a host that uses the font override, the script works with the already-created services and preserves the font mount.
2. Keep the previous Git revision and image tags. Build the new images before stopping traffic. For schema changes, schedule maintenance and stop the gateway, frontend, Beat, worker and backend before invoking `up -d --wait` at the new tag. Confirm that `migrate` completed and verify the endpoints above.
3. If code can run against the applied schema, select the previous revision and image tag and restart after comparing migrations. For incompatible or irreversible changes, keep writers stopped and restore the database and all file volumes from the same recovery point using an empty database and empty file volumes. Verify `sha256sum -c SHA256SUMS` and `pg_restore --list` before restoration. Run `pg_restore --exit-on-error` against the new database as the database owner. Extract the upload archive into the three mounted destinations as UID 10001 using the backend image. Restore into an isolated Compose project first and verify users, attachments and chat. Switch production only after the restore is proven.

Run the backup command from an operator-managed scheduled job during an agreed maintenance window. Keep encrypted copies off the server and apply a retention policy on that storage. The script does not delete snapshots. Schedule a restore drill and alert on backup age, readiness failures, worker backlog and disk usage. Configure the external uptime monitor and error tracking service once the production host and alert recipients are available. See [security reports](../SECURITY.md) for disclosure.
