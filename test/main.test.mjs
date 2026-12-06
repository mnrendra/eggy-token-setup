import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const MAIN = fileURLToPath(new URL("../src/main.mjs", import.meta.url));
const POST = fileURLToPath(new URL("../src/post.mjs", import.meta.url));
const TOKEN = "ghs_0123456789abcdefghijABCDEFGHIJ";
const JWT = "aaa.bbb.ccc";

async function withServer(handler, run) {
  const requests = [];
  const server = createServer((req, res) => {
    requests.push({ method: req.method, url: req.url, headers: req.headers });
    handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    return await run(origin, requests);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function runMain(env) {
  const dir = mkdtempSync(join(tmpdir(), "eggy-setup-"));
  const output = join(dir, "output");
  const state = join(dir, "state");
  writeFileSync(output, "");
  writeFileSync(state, "");

  return new Promise((resolve) => {
    const child = spawn(process.execPath, [MAIN], {
      env: { PATH: process.env.PATH, GITHUB_OUTPUT: output, GITHUB_STATE: state, ...env },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (code) =>
      resolve({ code, stdout, stderr, output: readFileSync(output, "utf8"), state: readFileSync(state, "utf8") })
    );
  });
}

function runPost(env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [POST], {
      env: { PATH: process.env.PATH, ...env },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

test("mints, masks, and writes outputs and state", async () => {
  await withServer(
    (req, res) => {
      if (req.url.startsWith("/oidc")) return json(res, 200, { value: JWT });
      if (req.url === "/api/token") return json(res, 200, { token: TOKEN, expires_at: "2030-01-01T00:00:00Z", repository: "octo/example" });
      json(res, 404, {});
    },
    async (origin, requests) => {
      const result = await runMain({
        "INPUT_BROKER-URL": `${origin}/`,
        ACTIONS_ID_TOKEN_REQUEST_URL: `${origin}/oidc?api-version=2.0`,
        ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-token",
        GITHUB_REPOSITORY: "octo/example",
      });

      assert.equal(result.code, 0, result.stderr);
      assert.match(result.stdout, new RegExp(`::add-mask::${TOKEN}`));
      assert.match(result.output, new RegExp(`token<<ghadelim_[0-9a-f]+\\n${TOKEN}\\n`));
      assert.match(result.state, new RegExp(`token<<ghadelim_[0-9a-f]+\\n${TOKEN}\\n`));

      const oidc = new URL(requests[0].url, origin);
      assert.equal(oidc.searchParams.get("audience"), origin);
      assert.equal(requests[1].headers.authorization, `Bearer ${JWT}`);
    }
  );
});

test("does not let a broker error inject workflow commands", async () => {
  await withServer(
    (req, res) => {
      if (req.url.startsWith("/oidc")) return json(res, 200, { value: JWT });
      json(res, 403, { error: "denied\n::add-mask::oops\n::stop-commands::x" });
    },
    async (origin) => {
      const result = await runMain({
        "INPUT_BROKER-URL": origin,
        ACTIONS_ID_TOKEN_REQUEST_URL: `${origin}/oidc?api-version=2.0`,
        ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-token",
        GITHUB_REPOSITORY: "octo/example",
      });

      assert.equal(result.code, 1);
      assert.equal(result.stderr.trim().split("\n").length, 1);
      assert.match(result.stderr, /^::error::Broker rejected token request \(HTTP 403\): denied%0A::add-mask::oops/);
      assert.equal(result.output, "");
    }
  );
});

test("refuses to follow broker redirects", async () => {
  await withServer(
    (req, res) => {
      if (req.url.startsWith("/oidc")) return json(res, 200, { value: JWT });
      res.writeHead(307, { Location: "http://127.0.0.1:1/steal" });
      res.end();
    },
    async (origin, requests) => {
      const result = await runMain({
        "INPUT_BROKER-URL": origin,
        ACTIONS_ID_TOKEN_REQUEST_URL: `${origin}/oidc?api-version=2.0`,
        ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-token",
        GITHUB_REPOSITORY: "octo/example",
      });

      assert.equal(result.code, 1);
      assert.match(result.stderr, /Failed to reach OIDC Token Broker/);
      assert.equal(requests.length, 2);
    }
  );
});

test("rejects a token scoped to a different repository", async () => {
  await withServer(
    (req, res) => {
      if (req.url.startsWith("/oidc")) return json(res, 200, { value: JWT });
      json(res, 200, { token: TOKEN, repository: "evil/repo" });
    },
    async (origin) => {
      const result = await runMain({
        "INPUT_BROKER-URL": origin,
        ACTIONS_ID_TOKEN_REQUEST_URL: `${origin}/oidc?api-version=2.0`,
        ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-token",
        GITHUB_REPOSITORY: "octo/example",
      });

      assert.equal(result.code, 1);
      assert.doesNotMatch(result.stdout + result.stderr, new RegExp(TOKEN));
      assert.equal(result.output, "");
    }
  );
});

test("fails clearly without id-token permission or GITHUB_REPOSITORY", async () => {
  const result = await runMain({});

  assert.equal(result.code, 1);
  assert.match(result.stderr, /id-token: write/);

  await withServer(
    (_req, res) => json(res, 200, { value: JWT }),
    async (origin, requests) => {
      const noRepo = await runMain({
        "INPUT_BROKER-URL": origin,
        ACTIONS_ID_TOKEN_REQUEST_URL: `${origin}/oidc?api-version=2.0`,
        ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-token",
      });
      assert.equal(noRepo.code, 1);
      assert.match(noRepo.stderr, /GITHUB_REPOSITORY is missing or invalid/);
      assert.equal(requests.length, 0);
    }
  );
});

test("post.mjs masks and revokes token cleanly, and fails closed on invalid GITHUB_API_URL", async () => {
  await withServer(
    (req, res) => {
      if (req.method === "DELETE" && req.url === "/installation/token") {
        res.writeHead(204);
        return res.end();
      }
      json(res, 404, {});
    },
    async (origin, requests) => {
      const ok = await runPost({
        STATE_token: TOKEN,
        STATE_timeout_ms: "5000",
        GITHUB_API_URL: origin,
      });
      assert.equal(ok.code, 0, ok.stderr);
      assert.match(ok.stdout, new RegExp(`::add-mask::${TOKEN}`));
      assert.match(ok.stdout, /Installation token revoked cleanly/);
      assert.equal(requests.length, 1);
      assert.equal(requests[0].headers.authorization, `Bearer ${TOKEN}`);

      // Non-HTTPS non-loopback GITHUB_API_URL MUST fail closed without sending token anywhere
      requests.length = 0;
      const badUrl = await runPost({
        STATE_token: TOKEN,
        GITHUB_API_URL: "http://ghe.evil.example/api/v3",
      });
      assert.equal(badUrl.code, 0);
      assert.match(badUrl.stdout, /::warning::Skipping token revocation: GITHUB_API_URL must use HTTPS/);
      assert.equal(requests.length, 0);
    }
  );
});
