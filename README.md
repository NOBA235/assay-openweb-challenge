# assay-openweb-challenge

**Assay** is a browser-based project for the Open Agentic Web Challenge.
Its goal is to help publishers test how their agents handle consent, private
data, untrusted peer replies, factual claims and attribution. A signed report
will identify the exact site files used in a run.

## What works today

Select any of five behavior checks, review the selection and download an
unsigned JSON plan. The planner works without a key. A five-agent assistant
can use the same controls. Tests against target sites, signed reports and
replays are still planned. No target receives a verdict from this version.

The [local Stage 1 check](docs/phase-1-checks.txt) passed with the scripted
model and Chrome. It skipped the live request because no Otari key was set.
The HTTP warning applies to local testing. Deployment requires HTTPS.

## Run locally

With Node.js 22 or newer, serve the static app with the upstream server after
setting up the reference checkout below. No package installation is needed.

```sh
node vendor/agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs apps/assay-site --host 127.0.0.1 --port 8080
```

Open [the test planner](http://127.0.0.1:8080/). Keep live credentials out of
local testing. The page disables the stock runtime's loopback cookie mirror.
The runtime can still store settings in browser storage for this origin.

## Verify

Run from the repository root with the server running in another terminal.
The final command requires Chrome or Chromium.

```sh
node vendor/agentic-web-ref/skills/agentify-website/scripts/build_network.mjs apps/assay-site/assay.hocon --manifest apps/assay-site/agent-manifest.json --check
node --test tests/plan.test.mjs
node vendor/agentic-web-ref/skills/agentify-website/scripts/check_partner.mjs http://127.0.0.1:8080/assay --origin http://127.0.0.1:8081
node vendor/agentic-web-ref/conformance/check_site.mjs http://127.0.0.1:8080/ --local-site
```

After editing the HOCON or manifest, run the first command without
`--check` to regenerate the network and discovery files.

The [network URL](http://127.0.0.1:8080/assay) exposes one public read
through the bridge, `get_report_status`, to the reserved sandbox origins
on 127.0.0.1 ports 8081–8083. It reports that no report is available.
No outbound peers are configured. Plan reads, edits and exports stay local
to the planner. The assistant sends requests to the selected AI provider.

## Reference checkout

Use Node.js 22 or newer and Chrome or Chromium. From the repository root,
download the official reference for local development.

```sh
git clone --depth 1 https://github.com/cognizant-ai-labs/agentic-web.git vendor/agentic-web-ref
git -C vendor/agentic-web-ref fetch --depth 1 origin tag 0.2.2
```

See the [protocol review](docs/phase-0.md) for the exact reference revision
and the [initial checks](docs/phase-0-checks.txt) for the upstream example.
Only the unchanged browser runtime ships with the site. See [NOTICE](NOTICE)
and the [Apache 2.0 license](apps/assay-site/runtime/LICENSE.txt).
