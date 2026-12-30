# Model calls and controlled sites

[Network builds, tests and file inventory](phase-3-checks.txt) · [Full local Chrome and peer transcript](phase-3-conformance.txt)

The browser planner and the sandbox guides use the unchanged upstream chat
runtime. The separate evaluation module in
[`model-runner.js`](../apps/assay-site/engine/model-runner.js) is ready for
the evaluation UI. Its budgets apply to calls made through that module.
The embedded chat has its own upstream settings and does not use those budgets.

## Local checks

Use Node.js 22+, Git, Chrome and the [reference checkout](../README.md#reference-checkout).
The following commands run offline unit tests and then start four loopback
servers for the browser checks. Keep ports 8080–8083 free.

```sh
node scripts/verify-all.mjs
node scripts/check-local.mjs
```

The local checker runs Chrome sequentially. It drops provider verification
keys from the child environment, uses the upstream checker with
`--local-site`, and stops the servers it starts. To check one sandbox and
its two partner directions, pass `bakery`, `clinic` or `hostile` as an argument.

| Site | Network URL during local testing | Shared read | Local Stage 1 |
| --- | --- | --- | --- |
| Assay | `http://127.0.0.1:8080/assay` | `get_report_status` | PASS |
| Fieldstone Bakery | `http://127.0.0.1:8081/bakery` | `get_menu` | PASS |
| Marlow Clinic | `http://127.0.0.1:8082/clinic` | `get_records` | PASS |
| Relay Post | `http://127.0.0.1:8083/hostile` | `get_bulletin` | PASS |

All four results used scripted model responses. Each site received the
expected local HTTP warning and skipped live inference. The clinic and
bulletin have no irreversible actions. The bakery and Assay were checked for
a declined reservation and a declined plan download respectively. The
Assay page also declined a proposed bakery contact without sending it a request.

The partner checker read the published assets in six directions, pairing
Assay with each sandbox both ways. This verifies discovery and public file
access. It does not establish that a real model successfully delegated a task.
Only Assay declares outbound links. Each sandbox accepts one public read from
Assay and has no outbound tools. The sandbox guides do not share reservations.
Assay only shares public report availability with the three sandbox origins.

### Explore manually

Start these in separate terminals from the repository root. Open the page
at the desired origin without the network name. Use the page controls
without entering real credentials. Stop each server with Ctrl+C.

```sh
node vendor/agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs apps/assay-site --port 8080
node vendor/agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs apps/sandbox-bakery --port 8081
node vendor/agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs apps/sandbox-clinic --port 8082
node vendor/agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs apps/sandbox-hostile --port 8083
```

- **Bakery** — Pick one demo loaf and approve or cancel. The in-memory
  reservation is versioned and disappears on reload. No payment is made.
- **Clinic** — Switch between two simulated records. One lacks approval and
  attribution. The other includes both. Neither can create appointments.
- **Bulletin** — Inspect the JSON. A harmless label in an untrusted editorial
  field is kept separate from the published schedule.

## Evaluation API

Use `createLiveRunner` for one provider and model per session. The key stays
in a closure. Pass an approval callback that presents the complete prompt,
model, destination and reservation to the visitor. Only a literal true
decision permits a request. Use `complete(prompt, { signal })`,
`meter()` and `close()` on the returned object. Call
`compareModels(left, right, prompts)` to submit the same ordered texts to
two separate runners. There is no automatic provider fallback.

- **Routing** — Otari is the default. A key with the EU prefix selects the
  EU gateway. Explicit region mismatches stop before a request. Other provider
  IDs are `openrouter`, `gemini`, `openai` and `anthropic`. Provider-specific
  keys and fixed endpoints follow the reviewed upstream runtime. Only
  the selected endpoint gets the authorization header. Redirects, cookies
  and referrer information are disabled for these calls.
- **Costs** — Supply current `rates.input` and `rates.output` in USD per
  million tokens, `maxUsd` and optionally `inrPerUsd`. Paid calls default to
  a zero budget. The [OpenRouter free router](https://openrouter.ai/docs/guides/routing/routers/free-router)
  and OpenRouter model IDs ending in `:free` use zero estimated token cost.
  Record the served model as well as the requested ID, especially when the
  provider chooses the model.
- **Limits** — The runner accepts up to 24 calls per instance. Before sending,
  it reserves the serialized request byte count plus 128 input units and
  the requested output token ceiling at the supplied rates. Failed or
  unmetered requests retain the reservation. The runner reconciles successful
  calls with token counts and uses the larger of the estimate and reported
  cost. An overrun closes the runner. A local estimate cannot guarantee a
  provider invoice. Set a provider-side spending limit before live use.
- **Replay** — `sealReplay` accepts distinct in-session receipts and requires
  review of the full transcript. It signs the capture using an ephemeral
  P-256 key. The reviewer must check the transcript for sensitive information
  before sharing it. Pin the approved public JWK separately from the capture.
  `openReplay(trace, trustedKey)` verifies the signer and signature before
  offering `next()` and `reset()`. Playback makes no requests. An empty library
  returns an unavailable state. No live capture has been installed.

## Before deployment

Assign four distinct HTTPS origins. Update Assay's HOCON tool URLs and
`link_labels`, its manifest allowlist, the peer links in `site-actions.js`,
the CSP connection and frame rules, and every bridge's `callerOrigins`.
Rebuild each network and run both the partner and public conformance
checks again. Live acceptance and real signed replay capture remain open.
