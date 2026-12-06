async function run() {
  const token = process.env.STATE_token;
  if (!token) return;

  const timeoutMs = Math.max(1000, Number(process.env.STATE_timeout_ms || "10000") || 10000);

  try {
    const res = await fetch("https://api.github.com/installation/token", {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "eggy-token-setup/1",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status === 204) {
      console.log("Installation token revoked cleanly.");
    } else {
      console.log(`Token revocation returned HTTP ${res.status} (may already be expired or revoked).`);
    }
  } catch (err) {
    console.log(`Token revocation skipped: ${err?.message || String(err)}`);
  }
}

run();
