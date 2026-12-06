import { USER_AGENT, logWarning, normalizeApiUrl, parseTimeout, sanitizeMessage } from "./lib.mjs";

async function run() {
  const token = process.env.STATE_token;
  if (!token) return;

  console.log(`::add-mask::${token}`);

  let baseUrl;
  try {
    baseUrl = normalizeApiUrl(process.env.GITHUB_API_URL || "https://api.github.com");
  } catch (err) {
    logWarning(`Skipping token revocation: ${sanitizeMessage(err?.message || String(err))}`);
    return;
  }

  const timeoutMs = parseTimeout(process.env.STATE_timeout_ms, 10000);

  try {
    const res = await fetch(`${baseUrl}/installation/token`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": USER_AGENT,
      },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status === 204) {
      console.log("Installation token revoked cleanly.");
    } else if (res.status === 401) {
      console.log("Installation token was already expired or revoked.");
    } else {
      logWarning(`Token revocation returned HTTP ${res.status}; the token stays valid until it expires.`);
    }
  } catch (err) {
    logWarning(`Token revocation failed: ${sanitizeMessage(err?.message || String(err))}`);
  }
}

run();
