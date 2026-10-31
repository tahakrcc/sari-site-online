# 2026-10-03 audit fixes

## Completed locally
- Canonical Turkish province names for profile creation/update and gallery queries.
- Explicit idempotent `migrations/normalizePlayerCities:run` for existing profiles; local run scanned 7 and changed 0. Production execution remains pending.
- Reset city camera snapshots when selecting a province; restored camera reports its focused gallery to the native selection/card.
- Failed showcase model loading exposes a retry action. Returning online retries failed models; successful models remain loaded.
- Gallery showcase counts resolve at most three unique vehicle IDs and require current ownership and a non-archived vehicle.
- Validation: 152 test files / 697 tests, typecheck, scale regression checks passed.

## Dependency advisories — local mitigations applied
- GHSA-vfj7-8cjw-p6xm: braces <=3.0.3; registry latest 3.0.3, advisory has no patched version.
- GHSA-86w9-cpqp-85rv: node-forge <=1.4.0; registry latest 1.4.0, advisory has no patched version.
- Installed paths originate in Expo CLI / Metro / code-signing tools. Audit lists 23 affected package entries, not 23 independent application exploits.
- No Expo downgrade or audit suppression was applied. Source-hash-checked local patches are installed through postinstall; see patches/README.md.
- Recheck upstream releases and apply a compatible patch with build/signing validation when available. Upstream advisories remain open; local exploit regressions are mitigated and tested.

No production deployment or store submission was performed in this pass.

## Independent review follow-up — completed locally
- Existing showcase models now update mesh hit-target indices when moving between galleries.
- Delayed errors from removed/replaced model requests are ignored. Retry warnings derive from current failed vehicle IDs, URLs and gallery indices; removing a failed vehicle or retrying clears its error state.
- Added regressions for model movement, delayed replacement failure, retry and removal. All 11 district scene tests, typecheck and scale checks passed.
- No store submission or production deployment in this follow-up.
