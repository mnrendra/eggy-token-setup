# Eggy Token Setup

Zero-dependency **Node 24** GitHub Action to mint short-lived, single-repository Verified GitHub App installation tokens via the [Eggy Token Broker](https://github.com/mnrendra/eggy-token-broker) — with **zero private keys in your repository** and **automatic post-job token revocation**.

## Quick Start

### 1. Install the GitHub App

Install the [GitHub App](https://github.com/apps/eggy-token-broker) on your target repository.

### 2. Add `.github/eggy-token-policy.json` to your default branch

Define which workflows, branches, events, and permissions may mint tokens. Grant only what each workflow needs:

```json
{
  "policies": [
    {
      "workflow": "release.yml",
      "branch": "main",
      "events": ["push"],
      "permissions": {
        "contents": "write",
        "pull_requests": "write"
      }
    }
  ]
}
```

Allowed permissions: `contents`, `pull_requests`, `issues`, `actions`, `metadata` (`read` only). The first rule matching workflow, branch, **and** event wins. The policy is always read from the default branch.

### 3. Use the action

```yaml
# .github/workflows/release.yml
on:
  push:
    branches: [main]

jobs:
  release:
    runs-on: ubuntu-latest
    permissions:
      id-token: write   # required to request the OIDC token
      contents: read
    steps:
      - id: eggy
        uses: mnrendra/eggy-token-setup@<full-commit-sha> # v1
      - run: gh pr list
        env:
          GH_TOKEN: ${{ steps.eggy.outputs.token }}
```

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `broker-url` | `https://eggy-token-broker.vercel.app` | Broker origin. Must be HTTPS (plain HTTP only for `localhost`/`127.0.0.1`/`[::1]`) with no path, query, or fragment. |
| `audience` | broker origin | OIDC audience. Must equal the broker's `OIDC_AUDIENCE`. |
| `revoke` | `true` | Revoke the token in the post-job step. |
| `timeout-ms` | `15000` | HTTP timeout (1000–120000 ms). |

## Outputs

| Output | Description |
| --- | --- |
| `token` | Installation token (masked in logs). |
| `expires-at` | ISO 8601 expiry timestamp. |
| `repository` | `owner/repo` the token is scoped to (verified to equal `GITHUB_REPOSITORY`). |

## Security notes

- **Pin this action to a full commit SHA.** It handles credentials, so a moving tag is a supply-chain risk.
- The token is available to every later step in the job. Only run trusted steps after this action, and avoid allowing it for events that run untrusted code (`pull_request_target`, `workflow_run`, `issue_comment`, …).
- The broker holds the GitHub App private key. If you use the hosted broker, you trust its operator; you can self-host the broker and set `broker-url`.
- Tokens expire after at most one hour and are revoked when the job ends (`revoke: true`).

Report vulnerabilities as described in [SECURITY.md](./SECURITY.md).

## Contributing & Support

- [Contributing Guidelines](./CONTRIBUTING.md)
- [Code of Conduct](./CODE_OF_CONDUCT.md)
- [Support](./SUPPORT.md)
- [Security Policy](./SECURITY.md)

## License

[MIT](./LICENSE)
