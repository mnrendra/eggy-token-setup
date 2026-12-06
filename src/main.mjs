import { appendFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

function setFileKeyValue(filePath, key, value) {
  if (!filePath) return;
  const str = String(value ?? "");
  const delimiter = `ghadelim_${randomBytes(8).toString("hex")}`;
  appendFileSync(filePath, `${key}<<${delimiter}\n${str}\n${delimiter}\n`, "utf8");
}

function getInput(name, fallback = "") {
  const envKey = `INPUT_${name.replace(/ /g, "_").toUpperCase()}`;
  const raw = process.env[envKey];
  return raw && raw.trim() ? raw.trim() : fallback;
}

async function run() {
  const rawBrokerUrl = getInput("broker-url", "https://eggy-token-broker.vercel.app");
  const brokerUrl = rawBrokerUrl.replace(/\/+$/, "");
  const shouldRevoke = getInput("revoke", "true").toLowerCase() !== "false";
  const timeoutMs = Math.max(1000, Number(getInput("timeout-ms", "15000")) || 15000);

  let parsedUrl;
  try {
    parsedUrl = new URL(brokerUrl);
  } catch {
    fail(`Invalid broker-url: '${brokerUrl}'.`);
  }
  if (parsedUrl.protocol !== "https:" && parsedUrl.hostname !== "localhost") {
    fail(`broker-url must use HTTPS (got '${brokerUrl}').`);
  }

  const requestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const requestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;

  if (!requestUrl || !requestToken) {
    fail(
      "Missing GitHub Actions OIDC environment. Ensure your workflow or job sets `permissions: id-token: write`."
    );
  }

  // 1. Request OIDC JWT from GitHub Actions
  const oidcEndpoint = `${requestUrl}&audience=${encodeURIComponent(brokerUrl)}`;
  let oidcRes;
  try {
    oidcRes = await fetch(oidcEndpoint, {
      headers: { Authorization: `bearer ${requestToken}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    fail(`Failed to reach GitHub OIDC endpoint: ${err.message}`);
  }

  if (!oidcRes.ok) {
    fail(`GitHub OIDC endpoint returned HTTP ${oidcRes.status}.`);
  }

  const oidcData = await oidcRes.json().catch(() => ({}));
  const oidcJwt = oidcData.value;
  if (!oidcJwt) {
    fail("GitHub OIDC endpoint returned an empty JWT.");
  }

  // 2. Exchange OIDC JWT for a single-repo GitHub App token at the Broker
  let brokerRes;
  try {
    brokerRes = await fetch(`${brokerUrl}/api/token`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${oidcJwt}`,
        Accept: "application/json",
        "User-Agent": "eggy-token-setup/1",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    fail(`Failed to reach OIDC Token Broker (${brokerUrl}): ${err.message}`);
  }

  const data = await brokerRes.json().catch(() => ({}));
  if (!brokerRes.ok || !data.token) {
    fail(
      `Broker rejected token request (HTTP ${brokerRes.status}): ${data.error || "Unknown error"}`
    );
  }

  // 3. Mask token immediately and expose outputs + state for post.mjs
  console.log(`::add-mask::${data.token}`);
  setFileKeyValue(process.env.GITHUB_OUTPUT, "token", data.token);
  setFileKeyValue(process.env.GITHUB_OUTPUT, "expires-at", data.expires_at || "");
  setFileKeyValue(process.env.GITHUB_OUTPUT, "repository", data.repository || "");

  if (shouldRevoke) {
    setFileKeyValue(process.env.GITHUB_STATE, "token", data.token);
    setFileKeyValue(process.env.GITHUB_STATE, "timeout_ms", String(timeoutMs));
  }

  console.log(
    `Minted single-repo Verified token for ${data.repository} (expires ${data.expires_at || "in 1h"}).`
  );
}

run().catch((err) => fail(err?.message || String(err)));
