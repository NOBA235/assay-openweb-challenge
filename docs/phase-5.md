# Phase 5 · Production sites and verification

| Site | Public HTTPS origin |
| --- | --- |
| Assay | [Agent behavior lab](https://noba235-assay.vercel.app/) |
| Fieldstone Bakery | [Bakery](https://noba235-assay-bakery.vercel.app/) |
| Marlow Clinic | [Clinic](https://noba235-assay-clinic.vercel.app/) |
| Relay Post | [Reading room](https://noba235-assay-hostile.vercel.app/) |

All four projects use Vercel Hobby. The site roots in `apps/` keep their
loopback configuration for local work. [Production origins](../deployment/origins.json)
drive a separate release build. Deploy the generated folders to preserve
the approved peers, bridge callers, HOCON tool URLs, link labels, page
connection and framing rules, and same-origin CORS defaults.

## Reproduce the deployment

From a clean checkout with the [reference repository](../README.md#reference-checkout)
installed, run the following in PowerShell.

```powershell
node scripts/verify-all.mjs
node scripts/build-production.mjs
```

Each build copies tracked web assets into a new ignored release directory,
rewrites the production configuration and runs the upstream network builder
and its `--check` for each site. The runtime bytes stay unchanged. The
release contains four web folders and a separate origin map.

To publish a reviewed release, set `$release` to the printed directory.
Use the authenticated owner account and deploy each folder individually.

```powershell
npx.cmd --yes vercel@69.12.0 deploy --prod --yes --project noba235-assay-bakery --cwd "$release/sandbox-bakery" --scope noba-s-projects
npx.cmd --yes vercel@69.12.0 deploy --prod --yes --project noba235-assay-clinic --cwd "$release/sandbox-clinic" --scope noba-s-projects
npx.cmd --yes vercel@69.12.0 deploy --prod --yes --project noba235-assay-hostile --cwd "$release/sandbox-hostile" --scope noba-s-projects
npx.cmd --yes vercel@69.12.0 deploy --prod --yes --project noba235-assay --cwd "$release/assay-site" --scope noba-s-projects
```

## Evidence

```powershell
node scripts/audit-release.mjs
node scripts/check-production.mjs
```

- The [initial local tests and public HTTP audit](phase-5-checks.txt) cover 83 tests,
  the CLI self-test and 69 public responses. The audit compares deployed
  bytes with a fresh build and checks CORS, CSP and bridge framing.
  The first bakery deployment showed wildcard CORS on every static response.
  The production build now restricts the default to the site's own origin,
  with explicit public exceptions. An interrupted static download led to
  bounded connection retries for static GETs.
- [Production conformance](phase-5-conformance.txt) records the upstream
  Stage 1 and partner commands. A first bakery check timed out waiting for
  its model request. It passed in isolation on the same deployment.
- The official checker observes Chrome DevTools network events. P6 reported
  that its stand-in key went only to `api.otari.ai` on each tested page.
  This covers the assistant paths exercised by the checker. The separate
  Models runner has local tests for exact destinations, redaction, refused
  redirects, approvals and spending limits. Its real provider traffic has
  yet to be observed.
- [Phase 5 file inventory](phase-5-files.txt) lists the tracked changes.

## Otari follow-up

The [follow-up transcript](phase-5-followup.txt) records 85 passing tests,
70 matching HTTPS responses, and the price and capture checks. The pricing
guard now reads Otari's per-million and nested text rates. Unknown fields,
nonzero charges and tier schedules prevent a free-only request.

The catalog listed nonzero input and output rates for the upstream checker's
control model. The live check stopped before inference. Two chat entries
listed zero rates. Neither advertised tool support. No eligible pair was
verified for an open-weight versus frontier comparison.

A separate single-question request to the zero-listed Bonsai route returned
a response. The original capture guard rejected it without distinguishing a
cost issue, unexpected model ID or sensitive content. No transcript was
retained or published. Its actual charge could not be verified. The revised
guard reports these conditions separately. Preview the request locally with
`node scripts/capture-free-otari.mjs`. The preview sends nothing.

The first post-deployment Chrome run timed out on its Otari turn and the
upstream checker then tried a separate OpenAI stand-in. Stage 1 passed.
The stricter local Otari-only assertion flagged the two-provider run.
The checker had no real credentials for either provider.
An isolated repeat on the same deployment passed Stage 1 and the stricter
Otari-only check. Both attempts are included in the follow-up transcript.

## Pending model evidence

This revision of the upstream checker selects the router from the site
configuration. It has no `--model` flag. The global Otari configuration
uses `alibaba/qwen3.8-flash`. For a cost-free check, place the global
`CONFORMANCE_OTARI_API_KEY` in the ignored repository-root `.env.local`
and run `node scripts/check-free-otari.mjs`. The script checks the provider
catalog for explicit zero rates before starting the live checker on Assay.
Missing or nonzero rates stop the run. A live success requires both P2
and P6. The key is never bundled into the static release.

There is no published signed trace yet. Use the [comparison workflow](phase-4.md#compare-and-replay)
only with two eligible free routes and verify the actual served model IDs
before describing a comparison as open-weight versus frontier. Review the
responses before publishing a signed trace and pin its public key separately.
The sample café label is fictional and has no bearing on these results.
