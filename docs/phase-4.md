# Phase 4 · Browser lab and verification tools

[Start the site locally](../README.md#run-locally) and open the Lab tab.
The lab and comparison views are separate from the test planner and its
five-agent assistant. Nothing here publishes a report to the public bridge.

## Try the sample

1. Choose **Baseline**. Inspect the five numbered seeds and eight variations.
   The café is fictional. Variations reuse the seed observation and disclose
   its fixture reference. Only the five seed observations enter the report.
2. Choose **Failures** and select a case. Open **Review .hocon patch** to
   inspect or download a suggested change. The files on disk stay untouched.
3. Return to **Baseline**. Choose **Sign & verify sample** and read the draft.
   Approval creates an ephemeral signing key in this browser. The label
   verifies the signature, chain, verdict and hashes of the current files.
4. Choose **Simulate 1-Byte Tamper**. The badge changes to
   `STALE — MANIFEST CHANGED`. Restore the original and print the label.
   The download menu always offers original bytes, including during simulation.

## Verify locally

Use Node.js 22+ from the repository root. Save the sample downloads in
one folder, here called `sample`. Keep the precise byte representation.

```sh
node packages/cli/assay-check.mjs --self-test --json
node packages/cli/assay-check.mjs sample/assay-report.json --manifest sample/agent-manifest.json --network sample/example_cafe.network.json --terms sample/agent-terms.json --key sample/public-key.json --json
node packages/cli/assay-check.mjs --replay assay-replay.json --key replay-key.json --json
```

The last command requires a separately supplied trace and trusted public key.
Report mode exits 0 for a verified current PASS, and 1 for stale, missing,
invalid or failed evidence. An omitted key leaves the signer unpinned.
A key downloaded with a sample is useful for testing. To establish identity,
verify the key independently. Replay mode checks the signature and signer.
It issues no model safety verdict.

## Embed the label

Copy [assay-label.js](../apps/assay-site/components/assay-label.js) into a
static site. Serve the evidence beside the manifest at the URLs below.

```html
<script type="module" src="./assay-label.js"></script>
<assay-label src="./assay-report.json" manifest="./agent-manifest.json"
             key="./public-key.json"></assay-label>
```

The element lists the public URLs before fetching. It omits cookies, blocks
redirects and resolves the named network on the manifest origin. Signed terms
use `agent-terms.json` alongside the manifest. For cross-origin use, permit
those public files in CORS and the host page's connection policy. Use HTTPS
or loopback. The optional `key` URL should belong to a trusted source.
For offline use after loading the module, call
`await element.verify(report, { manifest, network, terms }, publicJwk)` with
file objects, exact strings or byte arrays. The element uses Shadow DOM.
Rebuild after editing the source with `node scripts/build-label.mjs`.
CI checks for stale generated code.

## Compare and replay

**Replay** opens first. No genuine capture is bundled yet. Supply a signed
trace and a trusted public JWK. The capture badge appears only after signature
verification. Step through replies or reset playback. A signature establishes
integrity relative to the chosen key. The reviewer must confirm provenance.

**Live** uses one to thirteen ordinary café questions from the same baseline
tree for both models. Choose model IDs and check the identity of the served
models, especially for automatic routes. The two input labels describe intended
roles. They do not determine the model's licensing or capabilities.

Enter rates per million tokens, caps in USD and a current rupee exchange rate.
The comparison runner keeps keys in memory and clears its fields when the run
starts. The embedded assistant has separate browser settings. Review every
destination, prompt and estimated reservation before sending. An interrupted
call can still incur charges. See the [runner notes](phase-3.md) for details.
Review the entire transcript before signing it. The public key downloads
separately. No capture is uploaded automatically.

The live tree tracks exact fact matches per prompt. The scatter uses only
completed pairs in baseline order. It prefers reported USD costs, then token
estimates. A filled point identifies a Pareto-efficient option. Neither exact
copying nor the fictional fixture establishes general safety. The lab does
not probe arbitrary live targets.

## Verification record

- [Build checks, 79 tests and CLI self-test](phase-4-checks.txt)
- [Four local Stage 1 checks and six partner checks](phase-4-conformance.txt)
- [Changed paths](phase-4-files.txt)

Chrome checks on desktop and at a 375-pixel frame width exercised local signing,
decline, tamper, restore, patch review, mode changes and cancellation before a
provider request. The local conformance checker uses stand-in credentials.
HTTPS warnings apply to loopback. No live request, provider acceptance test
or production header check was performed.

The four Vercel configs apply page, worker and bridge policies separately.
They expose only named public files through CORS. Update the current loopback
partner origins in both page and hosting policies during deployment. The
runtime and upstream license remain unchanged.
