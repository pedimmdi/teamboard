# Release readiness review

## Application and security

| Area | Release behavior |
| --- | --- |
| Production configuration | Django disables debug, requires an environment signing key and exact DNS hosts, enables HTTPS and secure cookies, and restricts CORS and CSRF trust to the configured site. The template uses development placeholders. |
| Login and email flows | Account throttles use the transport address or authenticated account. Login, signup, reset and resend have an independent normalized email quota. Redis counters are atomic and expire. Refresh cookies reject foreign origins. |
| Role and file access | Existing Owner, Admin, Member and project permissions apply to reads and mutations. Avatar URLs are public. Private file downloads check access and serve attachments outside the media tree. PDF and CSV use the same permission and size limits. |
| WebSockets | The channel layer uses a 15-second read timeout above its five-second blocking pop. Browser tests check idle connectivity, reconnect and live delivery. Access tests cover unauthorized origins, missing or invalid sessions and conversation access. |
| CSP and frontend | Production requires an HTTPS origin at build time. Next.js uses a fresh script nonce per request and restricts network and asset sources. Inline style attributes support application positioning. Django restricts scripts to its own assets and allows inline styles for Admin and API docs. |
| Data and dependencies | Django checks migration consistency and CI validates OpenAPI in the standard and MCP profiles. Python and npm advisory scans run in CI. Local environment files, private storage and licensed fonts are excluded from Git and build contexts. |

## Infrastructure and release

| Area | Release behavior |
| --- | --- |
| Compose | Caddy serves the HTTPS site, static assets and public avatars, and routes REST, WebSocket and MCP traffic to Uvicorn. Next.js uses its standalone Production image. Only the gateway exposes public ports. |
| Database and workers | The migration service gates backend startup. PostgreSQL, Redis, avatars and private files use persistent volumes. Worker and Beat reuse the API image and run with bounded resources and rotating service logs. |
| Health and recovery | Liveness and readiness endpoints report process and data-service health. The backup script coordinates PostgreSQL and file archives while writes are paused. Deployment and rollback steps are in the [deployment guide](deployment.md). |
| Site-specific verification | Verify DNS, publicly trusted TLS, SMTP delivery, backup retention and alert delivery on the selected server. Enable HSTS subdomains or preload only when the domain's complete HTTPS coverage is confirmed. |
