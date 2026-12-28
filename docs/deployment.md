# Deploy TeamBoard on one server

Use Docker Compose 2.24.4 or newer. Point a DNS name to this host, allow inbound TCP 80/443 and UDP 443 for HTTP/3, and choose a private backup destination. Only Caddy publishes ports. It obtains and renews the public TLS certificate. PostgreSQL, Redis and the API use private Docker networks. Docker service names are stable across container recreation. The only configured subnet is the dedicated gateway/API network that Uvicorn trusts for peer addresses. Pick a different `TEAMBOARD_PROXY_CIDR` if it overlaps a local network.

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

The production overlay enables the browser consent and account pages with the same `TEAMBOARD_ENABLE_MCP` switch. `https://teamboardapp.ir` defaults to the documented stable ChatGPT and Claude callbacks when no explicit JSON allowlist is configured. An explicit JSON object replaces these defaults. Confirm the exact callback shown by each client. Test both discovery routes from outside the hosting network, then test consent, token refresh and a tool call through the actual provider before announcing availability. `offline_access` is an optional consent scope. Refresh tokens rotate and follow the existing idle lifetime.

For Gemini Apps development, `TEAMBOARD_MCP_GEMINI_ENVIRONMENTS=production` enables both paths on Google's production callback host. Each client stores the exact callback URIs registered for it. When the MCP issuer or frontend origin is `https://teamboardapp.ir`, the service ignores `test` and `sandbox` flags. Enable those flags only on isolated deployments. Clients registered through those environments must register again with production-only callbacks before they can connect to the public service. For registration errors, look for `mcp_oauth_registration_rejected` in backend logs. [Gemini configuration and verification](mcp-clients.md#gemini-oauth-interoperability)

Run Django management commands in the deployed profile with `docker compose exec backend /usr/local/bin/teamboard-production python manage.py <command>`, using the same Compose files and environment as startup.

Install the licensed archive with `python client/scripts/install-persian-font.py /path/to/IRANSansX.zip`. Copy the generated `client/public/fonts/iransansx` directory to a private server path and set `TEAMBOARD_IRANSANSX_DIR` to that absolute path. Add `-f docker-compose.fonts.yml` to the Compose commands everywhere you manage this stack. The frontend mounts the generated webfonts read-only and serves them to Persian readers. The licensed files stay outside Git and image layers. Deploy only the files and domains covered by your webfont license. The default installation uses Vazirmatn.

## Mail and Google sign-in

Use the existing SMTP account with verified sender addresses in Mailerino. Set `DEFAULT_FROM_EMAIL=no-reply@teamboardapp.ir` for automatic account, invitation and internal notification mail. Set `CONTACT_NOTIFY_EMAIL` to the private operator address and `CONTACT_SUPPORT_FROM_EMAIL=support@teamboardapp.ir` to enable replies in Django Admin under **Website → Contact messages**. Replies keep their text, delivery state and timestamps with the original submission. The Celery outbox retries temporary SMTP failures. Its stable message IDs and database locks prevent duplicate local jobs. A provider can still accept a message just before the worker loses its database connection, so exact-once delivery depends on the SMTP provider.

New verification and password-reset emails contain a five-digit code valid for 10 minutes. A resend replaces the old code. Invitation codes are valid for 30 minutes and require signing in with the invited, verified address. Existing links already in users’ inboxes follow the legacy expiry rules. Clear old pending link-based mail or let it expire at the cutover if needed.

New verification, reset, invitation, contact notification and support reply messages include both plain text and HTML in one email. The shared template uses bilingual copy with explicitly right-to-left Persian sections and selectable codes. The logo is the shared public asset at `/email/teamboard-mark.png` on `FRONTEND_URL`; the TeamBoard wordmark is also present as text for clients that block images. Deploy the worker and frontend from the same revision. Existing queued mail without template data is delivered as plain text. Test one message from each flow with the local email backend or a test mailbox after deployment. Respect each code's original validity period during testing.

Register a Google OAuth **Web application** with the exact callback `https://teamboardapp.ir/api/v1/accounts/google/callback/`. Set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` in `.env.production`. Only the client ID is passed to the frontend. The application uses a browser-bound state, PKCE, a nonce and signed ID-token validation. Accounts created through Google are associated with Google's subject identifier. Verified active TeamBoard accounts using Gmail may connect to the same verified Google mailbox. Other existing password accounts keep their existing sign-in method. New verified accounts use Gmail or Google Workspace identities.

The backend uses the existing `outbound` Docker network for the token exchange at `oauth2.googleapis.com` and the signing keys at `www.googleapis.com`. Allow DNS resolution and outbound HTTPS to both hosts if the server restricts egress. Caddy continues to reach the backend through the private `api` network, and PostgreSQL and Redis are available only on the private `data` network. Verify Google sign-in from the deployed site after applying the configuration.

## Upgrade, backup and rollback

1. Back up PostgreSQL and all attachment volumes together before changing the version. Run `sh scripts/backup-production.sh /private/teamboard-backups` from the repository root. It stops services that can write, checks the database archive and file archive, writes checksums and restarts the stack. On a host that uses the font override, the script works with the already-created services and preserves the font mount.
2. Keep the previous Git revision and image tags. Build the new images before stopping traffic. For schema changes, schedule maintenance and stop the gateway, frontend, Beat, worker and backend before invoking `up -d --wait` at the new tag. Confirm that `migrate` completed and verify the endpoints above.
3. If code can run against the applied schema, select the previous revision and image tag and restart after comparing migrations. For incompatible or irreversible changes, keep writers stopped and restore the database and all file volumes from the same recovery point using an empty database and empty file volumes. Verify `sha256sum -c SHA256SUMS` and `pg_restore --list` before restoration. Run `pg_restore --exit-on-error` against the new database as the database owner. Extract the upload archive into the three mounted destinations as UID 10001 using the backend image. Restore into an isolated Compose project first and verify users, attachments and chat. Switch production only after the restore is proven.

Run the backup command from an operator-managed scheduled job during an agreed maintenance window. Keep encrypted copies off the server and apply a retention policy there. The script leaves existing snapshots in place. Alert on command failure as well as backup age. A snapshot is ready to copy after the script publishes the `teamboard-<timestamp>` directory, the command exits successfully and the application becomes ready again. Back up any custom mount paths separately if they differ from the three upload volumes used by the script. Keep deployment secrets in separately managed secure storage.

### Confirm on the VPS

- Check the running image tag, migration status, readiness, workers and Beat. Verify external HTTPS and confirm that an alert reaches the intended operator.
- Check the backup schedule, the age and checksums of the latest off-server snapshot, and the date of the last isolated restore. Record the recovery time and confirm restored private storage remains private.
- Confirm real mail delivery and Google Sign-In with a test account. From a network outside the host, confirm MCP discovery, consent, one authorized tool call and revocation through the ChatGPT browser client.

[Monitoring and recovery commands](infrastructure.md#verification-and-recovery) · [Security reporting](../SECURITY.md)
