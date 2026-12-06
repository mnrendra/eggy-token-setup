# GitHub Copilot Instructions — eggy-token-setup

This repository implements a zero-dependency **Node 24** GitHub Action (`src/lib.mjs`, `src/main.mjs`, `src/post.mjs`) that exchanges a GitHub Actions OIDC token for a short-lived, single-repository GitHub App installation token via [eggy-token-broker](https://github.com/mnrendra/eggy-token-broker) and revokes it in the post-job step.

See [AGENTS.md](../AGENTS.md) and [CONTRIBUTING.md](../CONTRIBUTING.md) for full details.

## Key Guidelines for Code Generation & Code Review

- **Zero runtime dependencies:** Use only Node 24 built-ins (`fetch`, `AbortSignal.timeout`, `URL`, `node:fs`, `node:crypto`). Flag any PR that introduces external runtime packages.
- **Secret masking & command-injection safety:**
  - Ensure both the OIDC JWT and minted installation token are masked via `::add-mask::` before writing to `GITHUB_STATE` / `GITHUB_OUTPUT`.
  - Ensure all untrusted strings (broker errors, network errors, user inputs) pass through `sanitizeMessage` / `escapeData` (`%`, `\r`, `\n`) before `::error::` or `::warning::`.
  - Ensure `GITHUB_OUTPUT` / `GITHUB_STATE` writes use CSPRNG-delimited heredocs (`setFileKeyValue`) and fail loudly if `GITHUB_OUTPUT` is missing.
- **Network safety:**
  - `broker-url` must be normalized to an HTTPS origin (HTTP allowed only for `localhost`, `127.0.0.1`, `[::1]`) with no credentials, path, query, or fragment.
  - Every `fetch` request sending an `Authorization` header must specify `redirect: "error"` and `signal: AbortSignal.timeout(...)`.
  - `post.mjs` must respect `GITHUB_API_URL` (HTTPS only) for GitHub Enterprise Server compatibility.
- **Workflow & CI security:** Pin all third-party GitHub Actions to full 40-character commit SHAs, set `persist-credentials: false` on `actions/checkout`, and declare least-privilege `permissions`.
- **Testing & GitOps rules:** Run `npm run verify` (`npm run check` + `npm test`). Follow the repository's 1 Issue = 1 Branch (from `dev`) = 1 PR workflow (enforced by `mnrendra/eggy-gitops`): squash-merge `<type>: <summary>` PRs into `dev`, and merge-commit `release: v<version>` PRs from `dev` into `main` (version strictly greater than existing tags; include concise release notes, plus `BREAKING CHANGE:` in PR & commit description when bumping major version).
