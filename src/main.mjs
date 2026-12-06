import {
  ActionError,
  DEFAULT_BROKER_URL,
  USER_AGENT,
  buildOidcRequestUrl,
  getInput,
  logError,
  logWarning,
  normalizeBrokerUrl,
  parseBoolean,
  parseTimeout,
  readJson,
  sanitizeMessage,
  setFileKeyValue,
  validateAudience,
  validateBrokerResponse,
} from "./lib.mjs";

async function run() {
  const brokerOrigin = normalizeBrokerUrl(getInput("broker-url", DEFAULT_BROKER_URL));
  const audience = validateAudience(getInput("audience", brokerOrigin));
  const shouldRevoke = parseBoolean("revoke", getInput("revoke", "true"));
  const timeoutMs = parseTimeout(getInput("timeout-ms", "15000"));

  const requestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const requestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;

  if (!requestUrl || !requestToken) {
    throw new ActionError(
      "Missing GitHub Actions OIDC environment. Ensure your workflow or job sets `permissions: id-token: write`."
    );
  }

  if (!process.env.GITHUB_OUTPUT) {
    throw new ActionError("GITHUB_OUTPUT is not available; this action must run on a GitHub Actions runner.");
  }

  const expectedRepository = String(process.env.GITHUB_REPOSITORY ?? "").trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(expectedRepository)) {
    throw new ActionError("GITHUB_REPOSITORY is missing or invalid.");
  }

  // 1. Request an OIDC JWT from GitHub Actions, bound to the broker audience.
  let oidcRes;
  try {
    oidcRes = await fetch(buildOidcRequestUrl(requestUrl, audience), {
      headers: { Authorization: `bearer ${requestToken}`, "User-Agent": USER_AGENT },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new ActionError(`Failed to reach GitHub OIDC endpoint: ${err?.message || err}`);
  }

  if (!oidcRes.ok) {
    throw new ActionError(`GitHub OIDC endpoint returned HTTP ${oidcRes.status}.`);
  }

  const oidcData = await readJson(oidcRes);
  const oidcJwt = typeof oidcData?.value === "string" ? oidcData.value : "";
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(oidcJwt)) {
    throw new ActionError("GitHub OIDC endpoint returned an empty or malformed JWT.");
  }
  console.log(`::add-mask::${oidcJwt}`);

  // 2. Exchange the OIDC JWT for a single-repo GitHub App token at the broker.
  let brokerRes;
  try {
    brokerRes = await fetch(new URL("/api/token", brokerOrigin), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${oidcJwt}`,
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      // Never let a redirect carry the OIDC JWT to another location.
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new ActionError(`Failed to reach OIDC Token Broker (${brokerOrigin}): ${err?.message || err}`);
  }

  const data = await readJson(brokerRes);
  if (!brokerRes.ok) {
    const reason = typeof data?.error === "string" ? data.error : "Unknown error";
    throw new ActionError(`Broker rejected token request (HTTP ${brokerRes.status}): ${reason}`);
  }

  const minted = validateBrokerResponse(data, expectedRepository);

  // 3. Mask first, then persist state for post.mjs, then expose outputs.
  console.log(`::add-mask::${minted.token}`);

  if (shouldRevoke) {
    if (process.env.GITHUB_STATE) {
      setFileKeyValue(process.env.GITHUB_STATE, "token", minted.token);
      setFileKeyValue(process.env.GITHUB_STATE, "timeout_ms", String(timeoutMs));
    } else {
      logWarning("GITHUB_STATE is not available; the token will not be revoked automatically.");
    }
  }

  setFileKeyValue(process.env.GITHUB_OUTPUT, "token", minted.token);
  setFileKeyValue(process.env.GITHUB_OUTPUT, "expires-at", minted.expiresAt);
  setFileKeyValue(process.env.GITHUB_OUTPUT, "repository", minted.repository);

  console.log(
    `Minted single-repo token for ${sanitizeMessage(minted.repository)} (expires ${sanitizeMessage(minted.expiresAt || "in 1h")}).`
  );
}

run().catch((err) => {
  logError(err instanceof ActionError ? err.message : `Unexpected error: ${err?.message || err}`);
  process.exitCode = 1;
});
