# Security, deployment and observability review

The review covers application code and repository configuration. Deployment verification uses the actual domain, TLS termination, secrets and service endpoints when those are selected.

## Application security

| Item | Repository result |
| --- | --- |
| Debug, secret, hosts | `config.production_settings` fixes debug to false and requires a strong environment secret and explicitly named DNS hosts. The HTTPS MCP settings inherit the same policy. |
| HTTPS, HSTS and cookies | The production profile enables HTTPS redirects, HSTS, and secure session, CSRF and refresh cookies. HSTS subdomains remain opt-in for the chosen domain. Set `TRUST_REVERSE_PROXY=True` only if the proxy overwrites forwarding headers and is the only ingress. |
| CSP and response headers | Django and Next.js enforce frame, plugin, base URL and form-target restrictions. Both provide frame denial and content-type sniffing protection. Script and style source controls need a deployment review of Next.js hydration, API docs and inline assets before enforcement. |
| Input validation | DRF serializers and domain services validate data and resource references. The public Markdown renderer blocks raw HTML and unsafe link protocols. Attachment content checks and size limits remain in their existing validators. |
| Sensitive endpoints | Login, verification and reset routes are throttled. MCP applies shared infrastructure ceilings and per-IP, per-user and per-client counters. There is no payment flow in the application. |
| CORS and permissions | Production CORS and CSRF trust the configured frontend origin. Workspaces, projects, chats, reminders and file downloads use existing role and resource-level permission checks, exercised by the regression suite. |
| Static and media | Static files collect into a separate directory. Public avatars and private downloads use separate storage paths. The Docker context excludes licensed local fonts, private uploads and local environment files. |
| Dependencies | `pip-audit` and `npm audit` found no known vulnerabilities in the current locks after updating ESLint's transitive `cross-spawn` dependency to 7.1.2. CI checks the locks on every run. |
| Git secrets | The dotenv files are ignored. A local scan of 133 reachable commits found no tracked dotenv file at the standard paths and no matches for the tested private-key, GitHub-token, AWS-access-key or OpenAI project-key signatures. |

## Deployment

| Item | Repository result |
| --- | --- |
| Docker | Compose has restart policies and health checks. The production overlay uses Daphne for the main API and separates worker and Beat. The backend image uses a separate dependency stage. A standalone Next.js production image runs as a non-root user. |
| Secret management | The images use environment-provided secrets. Choose the backing secret store when provisioning the server. |
| CI/CD | GitHub Actions runs tests, coverage, lint, dependency checks and builds. Deployment is a separate release step. |
| Reverse proxy and static serving | Configure the external proxy for gzip, cache control and the collected static files. Serve public avatars and immutable Next.js assets from their specific paths. Keep authorized attachments on their API download routes. |
| TLS, DNS and renewals | Provision and verify these for the official domain. Enforce the production profile after HTTPS is serving correctly. |
| Migrations | Complete the backup and migration as one release step before restarting the app processes. For large changes, use staged schema expansion and contraction, or plan a short maintenance window. |

Build the standalone frontend image from the repository root with the approved public origins:

```sh
docker build -f docker/frontend.production.Dockerfile \
  --build-arg NEXT_PUBLIC_API_URL="$NEXT_PUBLIC_API_URL" \
  --build-arg NEXT_PUBLIC_SITE_URL="$NEXT_PUBLIC_SITE_URL" \
  -t teamboard-frontend .
```

See the [infrastructure guide](infrastructure.md) for backend startup, static files and worker operation.

## Monitoring

| Item | Repository result |
| --- | --- |
| Errors and logs | Production Django logs include severity, timestamps and traceback frames. MCP request logs omit credentials and request bodies. Django and Next.js have application error boundaries. |
| Sentry, alerting and APM | Hook these into the selected monitoring service when environments and alert recipients are available. Current development checks include UI profiling and database/query benchmarks. |
| Health | `/health/live/` checks process response. `/health/ready/` checks PostgreSQL and the cache. Readiness failures return HTTP 503 with a generic body. |
