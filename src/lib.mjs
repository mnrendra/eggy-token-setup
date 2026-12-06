import { appendFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

export const DEFAULT_BROKER_URL = "https://eggy-token-broker.vercel.app";
export const USER_AGENT = "eggy-token-setup/1";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const MAX_MESSAGE_LENGTH = 1000;
// Installation tokens are printable ASCII without whitespace (e.g. "ghs_...").
const TOKEN_REGEX = /^[\x21-\x7e]{20,4096}$/;

export class ActionError extends Error {}

/**
 * Escape data for workflow commands (same rules as @actions/core) so that
 * untrusted text can never start a new `::command::` line.
 */
export function escapeData(value) {
  return String(value ?? "")
    .replace(/%/g, "%25")
    .replace(/\r/g, "%0D")
    .replace(/\n/g, "%0A");
}

/** Make untrusted text safe and bounded for logs and error annotations. */
export function sanitizeMessage(value) {
  const text = escapeData(value);
  return text.length > MAX_MESSAGE_LENGTH ? `${text.slice(0, MAX_MESSAGE_LENGTH)}…` : text;
}

export function logError(message) {
  console.error(`::error::${sanitizeMessage(message)}`);
}

export function logWarning(message) {
  console.log(`::warning::${sanitizeMessage(message)}`);
}

export function getInput(name, fallback = "", env = process.env) {
  const envKey = `INPUT_${name.replace(/ /g, "_").toUpperCase()}`;
  const raw = env[envKey];
  return raw && raw.trim() ? raw.trim() : fallback;
}

export function parseBoolean(name, value) {
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "yes"].includes(normalized)) return true;
  if (["false", "0", "no"].includes(normalized)) return false;
  throw new ActionError(`Input '${name}' must be 'true' or 'false'.`);
}

export function parseTimeout(value, fallback = 15000) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(120000, Math.max(1000, Math.floor(parsed)));
}

/**
 * Validate the broker URL and reduce it to its origin. The origin is used both
 * as the OIDC audience and as the base of the token request, so they can never
 * diverge because of case, trailing slashes, paths, queries or fragments.
 */
export function normalizeBrokerUrl(raw) {
  let url;
  try {
    url = new URL(String(raw).trim());
  } catch {
    throw new ActionError("Invalid broker-url.");
  }

  if (url.username || url.password) {
    throw new ActionError("broker-url must not contain credentials.");
  }
  if (url.search || url.hash || (url.pathname && url.pathname !== "/")) {
    throw new ActionError("broker-url must be an origin only (no path, query, or fragment).");
  }

  const isLoopback = LOOPBACK_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback)) {
    throw new ActionError("broker-url must use HTTPS.");
  }

  return url.origin;
}

/**
 * Validate a GitHub API base URL (e.g. https://api.github.com or GHES /api/v3).
 * Never falls back to another host on error so credentials cannot leak cross-origin.
 */
export function normalizeApiUrl(raw, label = "GITHUB_API_URL") {
  let url;
  try {
    url = new URL(String(raw ?? "").trim());
  } catch {
    throw new ActionError(`${label} is not a valid URL.`);
  }

  if (url.username || url.password) {
    throw new ActionError(`${label} must not contain credentials.`);
  }
  if (url.search || url.hash) {
    throw new ActionError(`${label} must not contain query or fragment parameters.`);
  }

  const isLoopback = LOOPBACK_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback)) {
    throw new ActionError(`${label} must use HTTPS.`);
  }

  return url.toString().replace(/\/+$/, "");
}

export function validateAudience(raw) {
  const audience = String(raw).trim();
  if (!audience || audience.length > 512 || /[\s\x00-\x1f\x7f]/.test(audience)) {
    throw new ActionError("Invalid audience input.");
  }
  return audience;
}

export function buildOidcRequestUrl(requestUrl, audience) {
  let url;
  try {
    url = new URL(requestUrl);
  } catch {
    throw new ActionError("ACTIONS_ID_TOKEN_REQUEST_URL is not a valid URL.");
  }
  if (url.username || url.password) {
    throw new ActionError("ACTIONS_ID_TOKEN_REQUEST_URL must not contain credentials.");
  }
  const isLoopback = LOOPBACK_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback)) {
    throw new ActionError("ACTIONS_ID_TOKEN_REQUEST_URL must use HTTPS.");
  }
  url.searchParams.set("audience", audience);
  return url.toString();
}

const REPO_NAME_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Validate the broker response before anything is written or logged. */
export function validateBrokerResponse(data, expectedRepository) {
  if (!data || typeof data !== "object") {
    throw new ActionError("Broker returned a malformed response.");
  }
  const expected = String(expectedRepository ?? "").trim();
  if (!REPO_NAME_REGEX.test(expected)) {
    throw new ActionError("GITHUB_REPOSITORY is missing or invalid.");
  }

  const { token, expires_at: expiresAt, repository } = data;

  if (typeof token !== "string" || !TOKEN_REGEX.test(token)) {
    throw new ActionError("Broker returned a malformed token.");
  }
  if (expiresAt !== undefined && expiresAt !== null && typeof expiresAt !== "string") {
    throw new ActionError("Broker returned a malformed expires_at.");
  }
  if (typeof repository !== "string" || !REPO_NAME_REGEX.test(repository)) {
    throw new ActionError("Broker returned a malformed repository.");
  }
  if (repository.toLowerCase() !== expected.toLowerCase()) {
    throw new ActionError(
      `Broker returned a token for '${repository}', expected '${expected}'.`
    );
  }

  return { token, expiresAt: expiresAt || "", repository };
}

/** Append a multi-line-safe `key<<delimiter` entry to a GitHub env file. */
export function setFileKeyValue(filePath, key, value) {
  if (!filePath) {
    throw new ActionError(`Runner file for '${key}' is not available.`);
  }
  const str = String(value ?? "");
  const delimiter = `ghadelim_${randomBytes(16).toString("hex")}`;
  if (key.includes(delimiter) || str.includes(delimiter)) {
    throw new ActionError(`Unexpected delimiter collision while writing '${key}'.`);
  }
  appendFileSync(filePath, `${key}<<${delimiter}\n${str}\n${delimiter}\n`, "utf8");
}

export async function readJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}
