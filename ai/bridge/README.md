# Optional Freebuff developer SDK bridge

This service lets the Anything AI Worker call [the official Codebuff SDK in Freebuff](https://github.com/CodebuffAI/freebuff/tree/main/sdk#readme). The SDK uses Node APIs, so this directory runs separately from the Cloudflare Worker. The default Worker deployment does not start this service.

Use an authorized **developer API key** for this integration. A Freebuff Chat login does not grant developer API access. Confirm allowed use, model availability, [terms](https://freebuff.com/terms-of-service), current pricing and spending limits with the provider before enabling it. At the time of testing, the SDK README's key link redirected to Freebuff's homepage. Never use browser cookies, CLI credentials or a consumer account token here.

## Test offline

From `ai/bridge`, use Node 24.2 or later and run

```sh
npm ci --ignore-scripts
npm test
```

The tests use the pinned SDK and substitute an in-memory response for its network requests. They exercise HTTP authorization, input and output handling, child process permissions and a complete SDK turn. No live developer key or model call is required. The dependency overrides keep the AI SDK and provider utilities on matching patched versions. Rerun the tests and `npm audit` when updating them.

## Enable on a Node host

1. Deploy just this directory to a dedicated unprivileged Node host or container with writable temporary storage. Keep the source and installed modules read-only. Use a reverse proxy with HTTPS and request limits. Disable request body and authorization header logging.
2. Install with `npm ci --omit=dev --ignore-scripts`. Configure the server through the host's secret manager.

   | Variable | Value |
   | --- | --- |
   | `CODEBUFF_API_KEY` | Developer credential. Keep it on the Node host only. |
   | `CODEBUFF_MODEL` | Model ID enabled for that credential. The SDK guide uses `google/gemini-3.1-flash-lite` in its custom agent example. |
   | `AI_BRIDGE_TOKEN` | A unique shared random secret. Generate one with `openssl rand -hex 32`. |
   | `HOST`, `PORT` | Optional. Defaults are `127.0.0.1` and `8789`. |

3. Run `npm start`. Route `POST /v1/chat` through the reverse proxy. Restrict outbound network access to the provider as appropriate for your infrastructure.
4. In the Anything AI Worker's **Settings → Variables and Secrets**, set `AI_BRIDGE_URL` to the full HTTPS URL ending in `/v1/chat` and `AI_BRIDGE_TOKEN` to the same secret as on the host. Store both as Worker secrets. Do not put them in public assets or commit them to source control.
5. Verify the provider shown in the app before submitting a short test prompt. The prompt may incur provider charges. Keep developer credits capped to limit costs, especially for public deployments.

## Behavior

The bridge accepts JSON with `system` and `messages` under `Authorization: Bearer <AI_BRIDGE_TOKEN>`. It forwards the system instructions and up to 12 messages (12,000 total message characters) to the Codebuff SDK. A successful response contains `reply` and `model`. Failures return a generic `error`.

Each request runs a text-only agent in a fresh process and empty home directory. No developer project, shell, files, additional agents or MCP tools are provided to the model. The parent strips inherited environment variables, limits concurrency to three runs, stops runs at 40 seconds and removes the temporary directory. The bridge does not save conversation history. The external provider receives the submitted content and can apply its own retention policies.
