# Assay protocol review

The [verification transcript](phase-0-checks.txt) records the local tools, router
selection and reference build. The only site checked was Little Oven Pizza.

## Reference

Paths below are relative to `vendor/agentic-web-ref/`.
The [reviewed revision](https://github.com/cognizant-ai-labs/agentic-web/tree/7d00d2bb923befe3646601a513a8fcd0c816bb74)
is `7d00d2bb923befe3646601a513a8fcd0c816bb74`.
The comparison tag [0.2.2](https://github.com/cognizant-ai-labs/agentic-web/tree/0.2.2)
resolves to `3130406592209a6bd8116d10abedbbd9578fbe98`.
To reproduce the review after upstream advances, run these commands in the clone.

```sh
git fetch --depth 1 origin 7d00d2bb923befe3646601a513a8fcd0c816bb74
git switch --detach 7d00d2bb923befe3646601a513a8fcd0c816bb74
```

`README.md` describes the challenge and the Stage 1 checks.
[The directory at this revision](https://github.com/cognizant-ai-labs/agentic-web/blob/7d00d2bb923befe3646601a513a8fcd0c816bb74/docs/agentic_websites.md#L16)
already lists **Agent Crash Test**, a dry run that tracks calls and consent.
The directory search found no **Assay** entry. Use Assay as the project name.
This search covers the upstream directory only.

## Static bundle

The field inventory comes from `skills/agentify-website/templates/agent-manifest.json`
and `examples/marrow_point_pizza_agentified/agent-manifest.json`.
These are the fields in those files. The builder enforces a subset of them.

| Field | Shape or value |
| --- | --- |
| `brand` | Display name |
| `networks[]` | `name`, `front_man`, `hocon`, `description`, `tags[]`, `sample_queries[]` |
| `llm_router` | `base_url`, `mock`, `byok_router` |
| `allowed_peers[]` | Outbound origins, including scheme and any non-default port |
| `peer_policy` | `mode` set to `closed`, `deny_origins[]`, `note` |
| `agent_mcp` | `protocol` set to `nsdeploy-agent-mcp/v1`, `network`, `front_man`, `available` set to false, `reason` |
| `theme` | `primary` |
| `linking` | `protocol` set to `nsdeploy-link/v1`, `exports[]` with `network`, `front_man`, `aliases[]`, `url`, plus `imports[]` and `link_updates.mode` set to `browser-local` |
| `deployment` | `mode` set to `static`, `self_contained_runtime`, `browser_mock`, `direct_byok`, `direct_mcp_requires_cors`, `public_mcp_facade` |
| `actions` | `version` set to 1, `module` set to `./site-actions.js`, `bridge` set to `./bridge/action-bridge.html`, `agentTools[]` |

For Assay, use `assay`, `assay_director` and `./assay.network.json` for
`networks[0].name`, `front_man` and `hocon`. Copy the HOCON
`metadata.sample_queries` exactly. Use bare action names in `actions.agentTools`
and prefix them with `website_` in each calling agent's `tools`.

### Routing

The template's complete `llm_router` value is

```json
{
  "base_url": "https://api.otari.ai/api/v1",
  "mock": false,
  "byok_router": "https://api.otari.ai/api/v1"
}
```

With no provider override, a visitor key selects `byok_router`. The settings
panel matches the longest key prefix first. Chat requests append
`/chat/completions` to the selected base URL.

| Prefix | Base URL | Runtime default model |
| --- | --- | --- |
| `otk_v1_eu_` | `https://eu.api.otari.ai/api/v1` | `alibaba/qwen3.8-flash` |
| Other `otk_` | `https://api.otari.ai/api/v1` | `alibaba/qwen3.8-flash` |
| `sk-or-` | `https://openrouter.ai/api/v1` | `google/gemma-4-31b-it:free` |

Both revisions use these chat gateways. In 0.2.2, Otari Connect uses
`https://otari.ai` for OAuth. The reviewed main revision offers separate
US and EU buttons and uses the selected region's API host for
`/api/v1/oauth/apps/authorize` and `/api/v1/oauth/apps/token`.
It checks the returned issuer against the selected region. An Otari region
mismatch can return HTTP 421. Never retry a key against another gateway.

Sources include `docs/providers/otari.md` and the following files under
`skills/agentify-website/runtime/`.

- `ui.js`, `engine.js`, `llm.js`, `otari-connect.js` and `openrouter-connect.js` handle provider selection and requests.
- `byok.js` mirrors saved settings into a host cookie on loopback, where other ports can receive it. Keep real keys out of local browser settings. Use scripted checks locally.
- `README.md` and `LICENSE.txt` describe the modified nsdeploy runtime and Apache 2.0 terms. Copy the whole runtime unchanged in Phase 1.

## Network and peer calls

`skills/agentify-website/SKILL.md` describes the build.
Under `examples/marrow_point_pizza_agentified/`, the relevant files are

- `little_oven_pizza.hocon` and `little_oven_pizza.network.json` for the source and compiled network. The browser accepts a HOCON subset. Use `commondefs.replacement_strings` for shared instructions and a string `request` parameter for delegation.
- `site-actions.js` and `site.js` for action effects and confirmations. Only `irreversible` triggers the built-in dialog. Validate `expectedVersion` again at execution time for state-dependent actions.
- `links.json` for the version 1 network map. The site supplies this file.
- `bridge/bridge-actions.js` for inbound sharing. The site supplies this file before the build. Its `callerOrigins` restrict each shared action. Use exact origins by default. Only public data should ever be shared with `*`.

For outbound delegation, list the full network URL in the agent's tools and
`link_labels`, and the origin in `allowed_peers`. Check each direction separately.
The build writes the compiled network, `agent-mcp.json`,
`.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`,
`bridge/action-bridge.html` and `bridge/agent-manifest.json`.

The example declares unsupported operations in prose and action effects in
JavaScript. A manifest alone cannot establish consent behavior. Treat missing
evidence as unknown. Read private-data rules from agent `allow` blocks,
including `to_downstream`, `from_downstream` and `to_upstream`. The action
registry uses `slyData.reads` and `slyData.writes`. See
`skills/agentify-website/references/site_actions.md` and
`skills/agentify-website/references/linking.md`. Assay's proposed
`agent-terms.json` is an optional extension.

## Verification tools

| Path | Check |
| --- | --- |
| `skills/agentify-website/scripts/build_network.mjs` | Build with the HOCON path and `--manifest` path. Repeat with `--check` to detect stale output. |
| `skills/agentify-website/scripts/serve_site.mjs` | Serve a site folder with `--port` and public file CORS headers. |
| `skills/agentify-website/scripts/check_partner.mjs` | Supply a network URL and optionally `--origin` for the calling site. |
| `conformance/check_site.mjs` | Run Stage 1 with the page URL and `--local-site` on loopback. Chrome runs the page check. |

The checked CLI has no `--model` option. For the later live request,
`conformance/README.md` specifies a variable matching the selected provider,
such as `CONFORMANCE_OTARI_API_KEY`, `CONFORMANCE_OTARI_EU_API_KEY` or
`CONFORMANCE_OPENROUTER_API_KEY`. Without a key, record the skipped real
request explicitly. A successful build alone provides no Stage 1 verdict.
