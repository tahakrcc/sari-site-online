# Temporary dependency security patches

These are local mitigations for GHSA-vfj7-8cjw-p6xm (braces 3.0.3) and GHSA-86w9-cpqp-85rv (node-forge 1.4.0), pending upstream patched releases.

`npm install` / `npm ci` runs `scripts/apply-security-patches.mjs` through postinstall. Exact source hashes are checked before any writes, and re-running is idempotent. Unexpected upstream source fails installation for review. Do not use `--ignore-scripts` for builds; if it was used, run `npm run postinstall` before using Expo tooling.

- braces: parser nesting capped at 128; direct AST entrypoints validate depth and node count iteratively before recursive walkers. Normal application glob patterns remain supported.
- node-forge: validates the complete nested DigestAlgorithm element count and optional empty primitive NULL, preserving valid absent-NULL forms. No cryptographic primitive or padding implementation is replaced.

`npm run test:security-patches` exercises malformed patterns/ASTs and correctly padded RSA signatures with extra nested elements, plus valid signing algorithms. Both vulnerability reproductions failed before the patch and pass afterward.

Package versions are intentionally unchanged. npm audit will still report the original version advisories; this is not an upstream fix or an audit suppression. Remove these patches only after moving to verified upstream fixed versions and retaining the regression tests.
