# GitHub OIDC Token Minter Action

Zero-config GitHub Action to mint short-lived, single-repository, **Verified** GitHub App installation tokens via an OIDC Token Broker — with **zero private keys in your repository** and **automatic post-job token revocation**.

## Quick Start (Zero Env Setup)

### 1. Install the GitHub App
Install the [GitHub App](https://github.com/apps/eggy-token-broker) on your target repository.

### 2. Add `.github/eggy-token-policy.json` to your default branch (`main`)
Define which workflows, branches, events, and permissions are allowed to mint tokens:

```json
{
  "policies": [
    {
      "workflow": "main.yml",
      "branch": "main",
      "events": ["push"],
      "permissions": {
        "contents": "write",
        "pull_requests": "write",
        "issues": "write",
        "actions": "write",
        "metadata": "read"
      }
    }
  ]
}
```

## License

[MIT](./LICENSE)
