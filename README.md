# assay-openweb-challenge

**Assay** is a browser-based project for the Open Agentic Web Challenge.
Its goal is to help publishers test how their agents handle consent, private
data, untrusted peer replies, factual claims and attribution. A signed report
will identify the exact site files used in a run.

## Development

See the [protocol review](docs/phase-0.md) and [verification transcript](docs/phase-0-checks.txt).
The checks cover the upstream example. The Assay site is still in planning.

Use Node.js 22 or newer and Chrome or Chromium. From the repository root,
download the official reference for local development.

```sh
git clone --depth 1 https://github.com/cognizant-ai-labs/agentic-web.git vendor/agentic-web-ref
git -C vendor/agentic-web-ref fetch --depth 1 origin tag 0.2.2
```

The reference checkout stays out of Git and deployment bundles.
