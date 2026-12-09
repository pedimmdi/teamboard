# Changelog

## 1.0.0 — 2026-12-07

- Shipped the bilingual TeamBoard workspace with projects, tasks, private attachments, real-time chat, calendars, reminders, reports and a public blog.
- Stabilized idle WebSockets, added transport and email quotas for sensitive account endpoints, and improved workspace selection and recovery.
- Added private PDF and UTF-8 CSV uploads in chat and comments. Existing attachment limits and access checks apply.
- Added the Production Compose stack with Caddy, TLS, Django static assets, Next.js standalone, optional MCP and the licensed-font override.

- Added optional TeamBoard MCP access over Streamable HTTP with OAuth discovery, PKCE, read and write scopes, and revocation.
- Added typed tools for TeamBoard accounts, workspaces, projects, tasks, conversations, notifications, calendars, reminders, reports and published content.
- Added first-party approval for MCP task deletion, account connection management and public AI integration guides in English and Persian.
- Added backend, browser and dependency checks for the MCP integration to GitHub Actions.
