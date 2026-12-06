# Contributing Guidelines

Thank you for your interest in contributing to **eggy-token-setup**! Please follow the guidelines below so changes remain secure, minimal, and easy to review.

By participating in this project, you agree to abide by our [Code of Conduct](./CODE_OF_CONDUCT.md). For security vulnerabilities, **do not** open a public issue or pull request — follow [SECURITY.md](./SECURITY.md) instead.

## Prerequisites

- **Node.js 24+**
- **Git**

This action intentionally uses **zero npm runtime dependencies** to minimize supply-chain exposure. Do not introduce third-party runtime packages unless discussed with the maintainer first.

## GitOps Workflow (Mandatory)

This repository enforces a strict **1 Issue → 1 Branch (`from dev`) → 1 Pull Request** workflow:

### 1. Create an Issue ([.github/ISSUE_TEMPLATE.md](./.github/ISSUE_TEMPLATE.md))

Every Issue title **must** start with a valid commit prefix:

- **Regular task / fix / chore**: `<type>: <summary>` (e.g., `chore: update md files`, `feat: add audience check`, `fix: handle timeout`)
  - Valid types: `feat`, `fix`, `security`, `perf`, `refactor`, `docs`, `build`, `ci`, `chore`, `test`, `style`, `revert`.
  - When the Issue is created, GitHub Actions automatically creates a dedicated branch (`<type>/<slug>`) checked out from `dev`.
- **Release**: `release: v<major>.<minor>.<patch>` (e.g., `release: v1.0.0`), which must be strictly higher than the latest existing release tag.

### 2. Local Setup & Verification

```sh
git clone git@github.com:mnrendra/eggy-token-setup.git
cd eggy-token-setup
git fetch origin
git checkout <issue-branch-created-from-dev>

# Syntax check + unit & integration tests
npm run verify
```

All checks must pass before submitting a pull request. Add tests in `test/` for every bug fix, input validation rule, or behavioral change.

### 3. Security Invariants

Because this action handles GitHub OIDC tokens and GitHub App installation tokens, every contribution must preserve these invariants:

- Mask sensitive tokens (`::add-mask::`) **before** writing outputs, state, or log lines.
- Escape `%`, `\r`, and `\n` in untrusted values before printing GitHub Actions workflow commands (`::error::`, `::warning::`).
- Enforce `HTTPS` for `broker-url` and `GITHUB_API_URL` (plain `HTTP` is permitted only on loopback addresses for local tests).
- Set `redirect: "error"` and `AbortSignal.timeout(...)` on all `fetch` calls carrying `Authorization` headers.
- Pin all third-party GitHub Actions in `.github/workflows/` to full 40-character commit SHAs.

### 4. Pull Requests, Merge Strategy, & Releases ([.github/PULL_REQUEST_TEMPLATE.md](./.github/PULL_REQUEST_TEMPLATE.md))

- **1 Pull Request = 1 Issue**:
  - The Pull Request title **must match** the linked Issue title exactly.
  - `issues:` and `commits:` in the PR description are populated automatically by `eggy-gitops`, and merging the PR automatically closes the linked Issue.
- **Any branch → `dev` (Squash & Merge)**:
  - Title & resulting squash commit message match the PR title (`<type>: <summary>`).
- **`dev` → `main` (Create a Merge Commit — never Squash or Rebase)**:
  - Title & resulting merge commit message **must** be `release: v<version>` (e.g., `release: v1.0.0`).
  - Include a concise release note summary in the PR description (`issues:` and `commits:` will be placed below it automatically).
  - If `v<version>` increments the **MAJOR** version number, you **must** include `BREAKING CHANGE: <explanation>` in **both** the Pull Request description and the merge commit description.
  - If `v<version>` is lower than or equal to the latest existing release tag, CI blocks the PR and asks you to rename it.
  - Once merged to `main`, GitHub Actions automatically publishes Git tag `v<version>`, creates the GitHub Release notes, and updates floating `v<major>` and `v<major>.<minor>` tags.

Update [README.md](./README.md) and [action.yml](./action.yml) whenever inputs, outputs, or behavior change.

## Maintainer

[@mnrendra](https://github.com/mnrendra)
