# Connecting TeamBoard to AI clients

The official connection URL is `https://teamboardapp.ir/mcp`. TeamBoard uses exact callback entries for ChatGPT and Claude and a configurable registration policy for Gemini's generated callbacks. The tests exercise OAuth, PKCE, scopes, refresh and revocation. Confirm hosted behavior separately for each provider.

| Client surface | Documented availability | Connection path | Current verification |
| --- | --- | --- | --- |
| ChatGPT web | Business and Enterprise/Edu for full custom MCP with workspace permission. Pro can use read and fetch tools. Apply the provider's account and region rules. | Custom MCP server with OAuth and an approved callback. | Maintainer verified hosted read, task creation, deletion approval, revocation and reconnect. |
| Claude web and desktop | Custom remote connectors across free and paid plans with account and organization limits. | Custom connector with automatic registration or registered OAuth credentials as supported. | Official documentation reviewed. Hosted test pending. |
| Gemini Apps | Custom apps for eligible US adults, personal Google accounts, enabled History and English on supported surfaces. | Custom app URL with Dynamic Client Registration. Use preregistered credentials when the UI requires them. | Hosted-style integration tests pass. Verification with the production Gemini client is pending. |
| Gemini API and CLI | Developer products with their own availability and authentication. | Follow the configuration for the specific developer client. | Separate from verification of the consumer app. |

## ChatGPT

1. In the web app, open Plugins and select **Add custom MCP server**. In a managed workspace, enable custom MCP access according to the administrator policy first.
2. Enter the official TeamBoard MCP URL and select OAuth. Check the exact redirect URL shown for the connection. ChatGPT documents both a stable callback and callbacks unique to the connection.
3. Start the connection and review the scopes on TeamBoard. Confirm that `teamboard_whoami` returns your own account and that a workspace outside your membership is unavailable.
4. In a chat, type `@TeamBoard`, select the plugin and ask it to show your open tasks. Mention it again when a follow-up requires fresh data or another action. On a write connection, create one disposable task and retry with the same key to verify that it exists only once. Revoke the connection in TeamBoard and verify that another request requires authorization.

[ChatGPT connection settings](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) · [ChatGPT OAuth integration](https://developers.openai.com/plugins/build/auth)

ChatGPT can include an optional `ui_locales` parameter on `/oauth/authorize/`, for example `en-US en`. TeamBoard accepts one space-separated list of language tags up to 256 characters and uses the first supported language (`en` or `fa`) as a temporary browser default when no language is set. A well-formed list with unsupported languages uses the normal default. Malformed or repeated values return `invalid_request`. The language hint stays in the UI and has no effect on the registered callback, PKCE, resource, state or scopes. [OpenID Connect authorization request](https://openid.net/specs/openid-connect-core-1_0.html#AuthRequest)

## Claude

1. In Customize → Connectors, choose **Add custom connector**. Managed accounts may require a workspace owner to add it first.
2. Enter the official TeamBoard MCP URL. Choose automatic registration if the connection supports it, or use a client registered for Claude's exact callback on TeamBoard.
3. Sign in on TeamBoard, review the permissions and enable the connector in your conversation. Check it with **“List my workspaces”** and **«فضاهای کاری من را نمایش بده»**.
4. In a workspace you administer, test authorized and denied operations on disposable records. Remove the connector and verify the TeamBoard connection is revoked or revoke it from Security → AI connections.

[Claude remote connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) · [Claude authentication](https://claude.com/docs/connectors/building/authentication)

## Gemini Apps

1. Check that your account can use custom connected apps. Enter the official TeamBoard HTTPS endpoint in **Custom apps** or **Gemini Apps Developer Mode**, depending on the surface available to your account.
2. Select Dynamic Client Registration. The operator enables the production callback environment once. TeamBoard stores the exact callbacks Gemini supplies for each registered client.
3. Sign in on TeamBoard, review access and use the connected app. In Developer Mode, check the tool name, input, output and OAuth result for your account.
4. Verify a timezone-sensitive reminder using an explicit offset or `Asia/Tehran`, if the client requests and supports write permissions. Test revocation and reconnect before relying on the integration.

[Gemini Apps availability](https://support.google.com/gemini/answer/17209137) · [Gemini Apps Developer Mode](https://developers.google.com/connected-apps/mcp/dev-mode/usage) · [Gemini OAuth setup](https://developers.google.com/connected-apps/mcp/oauth)

### Gemini OAuth interoperability

Set `TEAMBOARD_MCP_GEMINI_ENVIRONMENTS=production` in `.env.production`. The official TeamBoard origin restricts Gemini to production callbacks. In an isolated deployment, explicitly enable the required environments. Each enabled host accepts `/r/<id>` and `/a/<id>` over HTTPS. A callback identifier is one path segment of 1–160 ASCII letters, digits, hyphens or underscores. A Gemini registration accepts up to six distinct callbacks. Exact allowlists for other providers retain their four-callback limit. [Deployment guide](deployment.md#mcp-and-licensed-persian-fonts) · [Google's callback patterns](https://developers.google.com/connected-apps/mcp/oauth#authorization-code-flow-simplified-version)

| Area | TeamBoard behavior and production check |
| --- | --- |
| Discovery and DCR | Authorization metadata lists the registration, authorization, token and revocation endpoints. Protected resource metadata links to the issuer. Use Gemini's Dynamic Client Registration mode and verify discovery returns HTTP 200. |
| Authorization and client authentication | Authorization Code with PKCE `S256`, exact registered redirect URI and approved scopes. DCR supports `none` and `client_secret_post`. Inspect the reason log if the client requests another method. |
| Resource and scopes | Authorization and initial token exchange require the canonical MCP `resource`. `teamboard.read` is required, and additional scopes depend on consent. Google's guide leaves the resource parameter unspecified, so confirm the live authorize and exchange requests use the canonical MCP URL. [MCP Authorization](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization#resource-parameter-implementation) |
| Refresh and revocation | TeamBoard rotates refresh tokens and detects reuse. Google's general Account Linking guide recommends extending an existing refresh token for persistent linking. Verify that Gemini stores each rotated token and can refresh twice, then disconnect and confirm the token is revoked. [Google Account Linking](https://developers.google.com/identity/account-linking#persistent-linking) |
| Streamable HTTP | Use `/mcp` over HTTPS. Test an authorized call, denial for a workspace outside the user's membership, and a call after revocation. |

Registration validation failures emit `mcp_oauth_registration_rejected` with a fixed `reason`, such as `invalid_callback_count`, `callback_environment_disabled`, `duplicate_callback` or `unsupported_client_auth_method`. The event contains only a fixed name and reason. HTTP 400 with `invalid_redirect_uri` alone cannot identify the rejected condition. [Gemini OAuth debugging](https://developers.google.com/connected-apps/mcp/oauth#debugging)

### Gemini API and CLI

The Gemini API and Gemini CLI have separate configuration and OAuth flows. A successful developer-client connection provides a result for that client. [Gemini API function calling](https://aistudio.google.com/docs/function-calling#mcp) · [Gemini CLI MCP setup](https://geminicli.com/docs/tools/mcp-server/)

## Troubleshooting

- Check the full endpoint path, authorization metadata and exact registered callback. A loopback development address is reachable only from the local environment.
- If login works but an operation is refused, check the connection's granted scope and the account's current workspace role. Use TeamBoard's approval page for sensitive operations.
- In Security → AI connections, revoke an old authorization before reconnecting with a different account or set of scopes. Manage any copies already received by the AI provider in that provider's data settings.
