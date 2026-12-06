# AGENTS.md

Instructions for AI coding agents working in **eggy-token-setup** (a zero-dependency Node 24 GitHub Action that exchanges a GitHub Actions OIDC JWT for a short-lived, single-repository GitHub App installation token via [eggy-token-broker](https://github.com/mnrendra/eggy-token-broker) and revokes it post-job).

## Repository Layout

- `package.json` — Zero-dependency metadata, Node 24 engine constraint, and convenience scripts (`check`, `test`, `test:watch`, `verify`).
- `action.yml` — GitHub Action metadata, inputs (`broker-url`, `audience`, `revoke`, `timeout-ms`), outputs (`token`, `expires-at`, `repository`), and `node24` entrypoints.
- `src/lib.mjs` — Pure, testable helpers: URL/origin normalization, audience validation, workflow-command escaping (`escapeData`), broker response validation, and delimiter-safe env-file writer (`setFileKeyValue`).
- `src/main.mjs` — Main action step: requests GitHub OIDC token, exchanges it at `POST /api/token`, masks secrets, writes `GITHUB_STATE` + `GITHUB_OUTPUT`.
- `src/post.mjs` — Post-job cleanup (`post-if: always()`): revokes the installation token via `DELETE /installation/token` against `GITHUB_API_URL`.
- `test/lib.test.mjs`, `test/main.test.mjs` — Unit and local HTTP server integration tests using `node:test`.
- `.github/workflows/{ci,issue,pr,release}.yml` — CI and GitOps governance/release workflows powered by [`mnrendra/eggy-gitops`](https://github.com/mnrendra/eggy-gitops).

## Required Verification Commands

Run all commands before declaring any task complete:

```sh
npm run verify
# Equivalent individual checks:
# node --check src/lib.mjs && node --check src/main.mjs && node --check src/post.mjs && node --test test/
```

## Non-Negotiable Security & Engineering Rules

1. **Zero npm runtime dependencies.** Keep `src/*.mjs` strictly on Node 24 built-in modules (`node:fs`, `node:crypto`, global `fetch`, `URL`, `AbortSignal`). Do not add `package.json` runtime dependencies or bundlers unless explicitly instructed by the user.
2. **Never leak tokens or JWTs.** Always emit `::add-mask::<secret>` *before* writing to `GITHUB_OUTPUT`, `GITHUB_STATE`, or logging anything after minting. Never log raw `Authorization` headers or token values.
3. **Prevent workflow command injection.** Pass all untrusted strings (broker error messages, exception messages, inputs) through `sanitizeMessage` / `escapeData` (`%`, `\r`, `\n`) before `::error::` or `::warning::`.
4. **Enforce origin-only HTTPS & block redirects.**
   - `normalizeBrokerUrl` must reject credentials, paths, query strings, fragments, and non-HTTPS URLs (except loopback `localhost`, `127.0.0.1`, `[::1]` over HTTP for local testing).
   - Every `fetch` carrying `Authorization` must set `redirect: "error"` and `signal: AbortSignal.timeout(...)`.
5. **Verify repository binding.** `validateBrokerResponse` must ensure `data.token` matches printable non-whitespace ASCII (`/^[\x21-\x7e]{20,4096}$/`) and `data.repository` matches `process.env.GITHUB_REPOSITORY` (case-insensitive).
6. **GitHub Actions supply-chain hygiene.** Pin every third-party `uses:` in `.github/workflows/*.yml` to a full 40-char commit SHA with a `# vX.Y.Z` version comment, set `persist-credentials: false` on `actions/checkout`, and declare minimal `permissions`.
7. **GitOps & workflow discipline.**
   - Every Issue title must start with `<type>: <summary>` (e.g., `chore: update md files`) or `release: v<version>` (e.g., `release: v1.0.0`). Regular issues auto-create a working branch from `dev`.
   - 1 PR = 1 Issue with identical title and linked `Closes #<number>`. PRs into `dev` use **Squash & Merge**; PRs from `dev` into `main` use **Create a Merge Commit** titled `release: v<version>` (> latest existing release, with short release notes, plus `BREAKING CHANGE:` in PR & commit description whenever bumping major version).
   - Scope edits strictly to the requested task; do not commit, tag, or push to remotes unless explicitly asked by the user.
