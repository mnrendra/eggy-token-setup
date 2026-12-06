import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ActionError,
  buildOidcRequestUrl,
  escapeData,
  normalizeApiUrl,
  normalizeBrokerUrl,
  parseBoolean,
  parseTimeout,
  validateAudience,
  validateBrokerResponse,
} from "../src/lib.mjs";

const TOKEN = "ghs_0123456789abcdefghijABCDEFGHIJ";

test("normalizeBrokerUrl reduces to a canonical origin", () => {
  assert.equal(normalizeBrokerUrl("https://Eggy-Token-Broker.vercel.app/"), "https://eggy-token-broker.vercel.app");
  assert.equal(normalizeBrokerUrl("http://localhost:3000"), "http://localhost:3000");
  assert.equal(normalizeBrokerUrl("http://127.0.0.1:3000"), "http://127.0.0.1:3000");
  assert.equal(normalizeBrokerUrl("http://[::1]:3000"), "http://[::1]:3000");
});

test("normalizeBrokerUrl rejects unsafe or ambiguous URLs", () => {
  for (const url of [
    "not a url",
    "http://example.com",
    "http://localhost.evil.com",
    "ftp://example.com",
    "https://user:pass@example.com",
    "https://example.com/api",
    "https://example.com?x=1",
    "https://example.com#frag",
  ]) {
    assert.throws(() => normalizeBrokerUrl(url), ActionError, url);
  }
});

test("escapeData neutralises workflow command injection", () => {
  assert.equal(escapeData("a\n::add-mask::x\r%"), "a%0A::add-mask::x%0D%25");
});

test("buildOidcRequestUrl sets the audience query parameter safely and enforces HTTPS", () => {
  const url = new URL(buildOidcRequestUrl("https://pipelines.example/token?api-version=2.0", "https://a.b&c"));
  assert.equal(url.searchParams.get("api-version"), "2.0");
  assert.equal(url.searchParams.get("audience"), "https://a.b&c");

  assert.throws(() => buildOidcRequestUrl("http://pipelines.example/token", "aud"), ActionError);
  assert.throws(() => buildOidcRequestUrl("https://u:p@pipelines.example/token", "aud"), ActionError);
});

test("normalizeApiUrl supports HTTPS (including GHES /api/v3) and loopback HTTP only", () => {
  assert.equal(normalizeApiUrl("https://api.github.com/"), "https://api.github.com");
  assert.equal(normalizeApiUrl("https://ghe.example.com/api/v3/"), "https://ghe.example.com/api/v3");
  assert.equal(normalizeApiUrl("http://127.0.0.1:4000"), "http://127.0.0.1:4000");
  assert.throws(() => normalizeApiUrl("http://ghe.example.com/api/v3"), ActionError);
  assert.throws(() => normalizeApiUrl("https://api.github.com?x=1"), ActionError);
});

test("validateAudience rejects control characters", () => {
  assert.equal(validateAudience("https://eggy-token-broker.vercel.app"), "https://eggy-token-broker.vercel.app");
  assert.throws(() => validateAudience("a\nb"), ActionError);
  assert.throws(() => validateAudience(""), ActionError);
});

test("parseBoolean and parseTimeout", () => {
  assert.equal(parseBoolean("revoke", "TRUE"), true);
  assert.equal(parseBoolean("revoke", "false"), false);
  assert.throws(() => parseBoolean("revoke", "flase"), ActionError);
  assert.equal(parseTimeout("abc"), 15000);
  assert.equal(parseTimeout("10"), 1000);
  assert.equal(parseTimeout("999999999"), 120000);
});

test("validateBrokerResponse accepts a well-formed response", () => {
  assert.deepEqual(
    validateBrokerResponse({ token: TOKEN, expires_at: "2030-01-01T00:00:00Z", repository: "Octo/Example" }, "octo/example"),
    { token: TOKEN, expiresAt: "2030-01-01T00:00:00Z", repository: "Octo/Example" }
  );
});

test("validateBrokerResponse rejects malformed tokens, missing GITHUB_REPOSITORY, and foreign repositories", () => {
  assert.throws(() => validateBrokerResponse({ token: `${TOKEN}\nsecret`, repository: "octo/example" }, "octo/example"), ActionError);
  assert.throws(() => validateBrokerResponse({ token: { a: 1 }, repository: "octo/example" }, "octo/example"), ActionError);
  assert.throws(() => validateBrokerResponse({ token: "short", repository: "octo/example" }, "octo/example"), ActionError);
  assert.throws(() => validateBrokerResponse({ token: TOKEN, repository: "octo/example" }, ""), /GITHUB_REPOSITORY/);
  assert.throws(() => validateBrokerResponse({ token: TOKEN, repository: "evil/repo" }, "octo/example"), /expected/);
  assert.throws(() => validateBrokerResponse(null, "octo/example"), ActionError);
});
