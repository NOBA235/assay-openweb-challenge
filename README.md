# assay-openweb-challenge

[Open Assay](https://noba235-assay.vercel.app/) · [Deployment and evidence](docs/phase-5.md)

**Assay** is a browser-based project for the Open Agentic Web Challenge.
Its goal is to help publishers test how their agents handle consent, private
data, untrusted peer replies, factual claims and attribution. A signed report
identifies the exact site files used in a run.

## What works today

Try the [behavior lab](docs/phase-4.md) without a key. Inspect a fictional
café case, review a HOCON fix, sign the sample and test a one-byte change.
The printable label and CLI share a verifier. The Models view can open
signed traces and compare exact café facts with approval for each call.

Select any of five behavior checks, review the selection and download an
unsigned JSON plan. The planner works without a key. A five-agent assistant
can use the same controls. The [offline engine](docs/phase-2.md) checks
structured evidence, proposes reviewable diffs and signs and verifies
reports. These modules are separate from the planner. No live target
results or replay traces are published.

All four [public HTTPS sites](docs/phase-5.md) passed Stage 1 with Chrome
and stand-in credentials. All six partner checks succeeded. Live provider
acceptance and a genuine comparison trace remain pending.

See [the model runner and sandbox guide](docs/phase-3.md) for the three
fictional sites, spending estimates, credential handling and signed playback.
The evaluation runner is separate from the embedded planner chat.

## Run locally

With Node.js 22 or newer, serve the static app with the upstream server after
setting up the reference checkout below. No package installation is needed.

```sh
node vendor/agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs apps/assay-site --host 127.0.0.1 --port 8080
```

Open [the lab](http://127.0.0.1:8080/). Keep live credentials out of
local testing. The page disables the stock runtime's loopback cookie mirror.
The runtime can still store settings in browser storage for this origin.

## Verify

Run the four network checks and [85 local tests](docs/phase-5-followup.txt) with
Git and Node.js from the repository root. No server or key is required.

```sh
node scripts/verify-all.mjs
```

For the partner and browser checks, stop any preview on ports 8080–8083 first.
The script starts and stops all four local sites and requires Chrome or Chromium.

```sh
node scripts/check-local.mjs
```

After editing the HOCON or manifest, regenerate the network and discovery files.

```sh
node vendor/agentic-web-ref/skills/agentify-website/scripts/build_network.mjs apps/assay-site/assay.hocon --manifest apps/assay-site/agent-manifest.json
```

The [network URL](http://127.0.0.1:8080/assay) exposes one public read
through the bridge, `get_report_status`, to the reserved sandbox origins
on 127.0.0.1 ports 8081–8083. It reports that no report is available.
Assay can ask Fieldstone Bakery, Marlow Clinic and Relay Post for public
information after visitor approval. Each request requires a separate decision.
The bridge keeps plan reads, edits and exports local to the planner.
The assistant sends requests to the selected AI provider.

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
