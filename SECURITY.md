# Security Policy

## Supported Versions

Security updates are applied to the latest stable release (`v1` / latest `main`). Please always pin this action to the full commit SHA of the latest release.

| Version | Supported |
| --- | --- |
| Latest release | ✅ |
| Older releases | ❌ |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues, discussions, or pull requests.

Instead, report vulnerabilities privately via GitHub's **[Private Vulnerability Reporting](https://github.com/mnrendra/eggy-token-setup/security/advisories/new)** ("Report a vulnerability" under the repository's **Security** tab).

Please include:

- Affected version(s) or commit SHA
- Step-by-step reproduction instructions or proof of concept
- Potential security impact (e.g., token exposure, workflow command injection, audience confusion)

> **Never** include real OIDC JWTs, GitHub App installation tokens (`ghs_...`), or private keys in a report.

## Response & Disclosure Timeline

We follow **[Coordinated Vulnerability Disclosure](https://vuls.cert.org/confluence/display/CVD/Coordinated+Vulnerability+Disclosure)**:

- **Acknowledgement**: within **5 working days**
- **Remediation & coordinated advisory**: targeted within **14 days** for confirmed vulnerabilities, depending on severity and complexity

## Security Design & Best Practices

- Zero npm runtime dependencies (`node24` native ESM + `fetch`).
- Tokens are masked with `::add-mask::` prior to writing `GITHUB_OUTPUT` / `GITHUB_STATE` and revoked automatically in `post.mjs`.
- Untrusted strings are escaped before emitting workflow commands, and HTTP redirects are rejected (`redirect: "error"`) so credentials never follow redirects.
- GitHub Actions workflows use least-privilege `permissions` and full-SHA-pinned actions monitored by Dependabot.
