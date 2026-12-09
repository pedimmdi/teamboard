# Changelog

## Unreleased

- Added component regression tests for the workspace switcher's empty state, retry after a failed request, and loading-to-ready transition. [PR #3](https://github.com/pedimmdi/teamboard/pull/3)
- Hardened GitHub Actions with pinned revisions and read-only permissions. Added weekly dependency checks and expanded local secret and backup exclusions.
- Refreshed the pinned Python and Node base images for available security fixes. Kept package managers out of the frontend runtime image.

## 1.2.0 — 2026-12-09

- Simplified the public MCP guide to focus on ChatGPT, with examples for reading, creating, editing and requesting task deletion. Consolidated the dashboard controls for viewing and revoking AI connections.
- Added account-wide Gregorian or Solar Hijri calendar settings and UTC or Iran time across devices. Kept date-only values on their saved day and left the API date formats intact.
- Simplified the signed-in contact form. The server uses account identity, and Django Admin supports replies through the support outbox.
- Added Google Sign-In and five-digit email flows for verification, password recovery and workspace invitations. Branded transactional email with bilingual HTML and plain-text fallback.
- Added a bilingual support page. Added light English and dark Persian screenshots to the project documentation.
- Accepted valid OAuth interface-language hints. Added configurable Gemini callback registration and limited the official deployment to Gemini production callbacks. ChatGPT continues to use its exact callback policy.
- Enabled outbound HTTPS from the production backend for Google token exchange and signing-key retrieval while preserving private database and Redis networks.

[Release notes](https://github.com/pedimmdi/teamboard/releases/tag/v1.2.0) · [Changes since v1.0.0](https://github.com/pedimmdi/teamboard/compare/v1.0.0...v1.2.0)

## 1.0.0 — 2026-12-07

- Shipped the bilingual TeamBoard workspace with projects, tasks, private attachments, real-time chat, calendars, reminders, reports and a public blog.
- Stabilized idle WebSockets, added transport and email quotas for sensitive account endpoints, and improved workspace selection and recovery.
- Added private PDF and UTF-8 CSV uploads in chat and comments. Existing attachment limits and access checks apply.
- Added the Production Compose stack with Caddy, TLS, Django static assets, Next.js standalone, optional MCP and the licensed-font override.
- Added optional TeamBoard MCP access over Streamable HTTP with OAuth discovery, PKCE, read and write scopes, and revocation.
- Added typed tools for TeamBoard accounts, workspaces, projects, tasks, conversations, notifications, calendars, reminders, reports and published content.
- Added first-party approval for MCP task deletion, account connection management and public AI integration guides in English and Persian.
- Added backend, browser and dependency checks for the MCP integration to GitHub Actions.

[Release notes](https://github.com/pedimmdi/teamboard/releases/tag/v1.0.0)
