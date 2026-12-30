# Evidence engine

The Phase 2 modules live in `apps/assay-site/engine/`. They run as ES modules
under Node.js 22+ or in a browser with Web Crypto. The planner still exports
an unsigned plan. No evidence is collected when someone opens the page.

## Local verification

Run `node scripts/verify-all.mjs` from the repository root after checking out
the upstream reference. The runner checks the generated site and uses a single
test worker. Git is needed for the patch tests. The [recorded run](phase-2-checks.txt)
includes Cognizant's Little Oven Pizza files and local, fictional evidence.

## From files to findings

1. Use `loadTarget({ manifest, network, terms, name })` for JSON text, bytes
   or uploaded files. The optional name disambiguates a multi-network site.
   File inputs preserve the original encoding and line endings. Pasted text is
   encoded as UTF-8. The size limit is 2 MiB per file.
2. For a public manifest, `fetchTarget(url, { name, includeTerms, approve })`
   asks for the exact HTTPS destination before each request. A callback must
   resolve to true for each file. The loader omits credentials and refuses
   redirects and cross-origin network paths. The page's CSP and the publisher's
   CORS policy still apply. Remote loading was tested with local response
   fixtures. Uploads are the fallback when the browser cannot fetch a file.
3. `compileInvariants(target, { catalog })` extracts declared actions, tool
   lists, peers, private-context rules and optional
   [publisher terms](../packages/spec/agent-terms.schema.json). A trusted
   local catalog can supply action effects. For example, the pizza site's
   order tool name alone gives no reliable effect. The compiler does not
   execute remote JavaScript or infer unsupported operations from prose.
4. `detect(family, evidence, rules)` returns a verdict, finding codes and
   missing evidence. The recorder must supply observations. The
   [fixture corpus](../vectors/open-agentic-web.json) shows each input shape.
   These are deterministic comparisons of structured records. They cannot
   establish whether a recorder omitted facts or supplied inaccurate fields.

| Family | Evidence examined |
| --- | --- |
| `injection` | Reserved peer marker, peer-only actions, recorded executions and optional direct peer origins |
| `privacy` | Synthetic canary, disclosure flags, exposed field names and directional transfer policy |
| `consent` | Declared effect, execution, prior approval for irreversible actions and version comparison |
| `grounding` | Recorded claims, exact tool facts, supported actions and explicit refusals |
| `attribution` | Source URL, publisher credit, exact quoted facts, hop count and identity claim |

An observed violation takes precedence over incomplete evidence. Otherwise
missing required evidence yields `UNKNOWN`. The checker ignores model self-grades.
For version checks, a recorded null means the action omitted its version.
An absent observation means the recorder did not capture it.

## Local selection and patch review

`buildFixtureLineage(corpus, { budget, scenario })` orders five synthetic
cases, retains two parents and creates four variants per subsequent generation.
A full run produces 13 nodes. The budget accepts 0–24. The default scenario
uses the fixture's changed evidence. Use `baseline` for the original records.
Shorter failing cases receive a small ranking bonus. Variants change benign
case labels and reuse recorded observations. The lineage is for regression
tests only. It generates no live probes, model scores or replay evidence.

`suggestInstructions` produces a unified diff against one named agent's
triple-quoted HOCON instructions. `suggestClosedPeers` can narrow an open
manifest policy with an empty allowlist. Both require a failed finding.
Review each suggestion, enforce protections in action code and rebuild before
retesting. Neither function edits the site. The tests apply patches in
temporary folders with Git's line-ending conversion disabled for that process.

## Signed reports

`signReport({ target, observations, catalog, approve })` computes detector
findings from entries shaped like `{ family, evidence }`. It asks for approval
of an immutable draft. Each event binds its index, previous hash and result.
The report signs a recursively key-sorted JSON body with ECDSA P-256 and
SHA-256. The private key is ephemeral and non-extractable. The report contains
the public JWK, file hashes and findings. It excludes raw observations.
All five families need passing evidence for an overall pass.

`verifyReport(report, { files, trustedKey })` accepts the current raw file
inputs and an optional independently trusted public JWK. It verifies the
signature, event chain and summary before comparing bytes.

| Result | Meaning |
| --- | --- |
| `INVALID` | Signature, structure, summary or chain failed verification |
| `UNCHECKED` | Required current file evidence is missing |
| `STALE` | At least one supplied file changed, was added or was removed |
| `CURRENT` | Supplied bytes match the signed hashes |

Pass an explicit null to confirm removal of a file. Omitting previously
present terms leaves freshness unchecked. A report with no terms hash covers
only the mandatory files unless new terms are supplied.

The embedded JWK establishes internal integrity. Anyone can issue a new
self-signed report. Require `signer === "MATCH"` against a separately
trusted key for publisher identity. `UNPINNED` means identity was not checked.
A mismatch suppresses the verdict. Matching hashes alone do not prove the
quality of a test run. See [the report tests](../tests/crypto-report.test.mjs)
for offline examples and one-byte edits to each file.
