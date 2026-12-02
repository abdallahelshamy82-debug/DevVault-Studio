import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const {
  isPrivateOrReservedIp,
  validateAndResolveTarget,
} = require("../.test-dist/lib/server/ssrf-guard.js");
const {
  encryptVaultData,
  decryptVaultData,
  parseDotEnv,
  resolveTemplateString,
} = require("../.test-dist/lib/vaultCrypto.js");
const { parseCurlCommand } = require("../.test-dist/lib/curlParser.js");
const {
  importPostmanCollection,
  exportPostmanCollection,
} = require("../.test-dist/lib/postmanCodec.js");
const { evaluateAssertions } = require("../.test-dist/lib/assertions.js");
const { computeResponseDiff } = require("../.test-dist/lib/responseDiff.js");
const {
  encodeBase64Utf8,
  decodeBase64Utf8,
  encodeBase64UrlUtf8,
  decodeBase64UrlUtf8,
  encodeUrlComponentSafe,
  decodeUrlComponentSafe,
  generateUuidV4,
  generateSecureSecret,
} = require("../.test-dist/lib/encodingLab.js");
const {
  signJwt,
  verifyJwtHmac,
  generateDemoAsymmetricJwt,
  verifyJwtAsymmetric,
} = require("../.test-dist/lib/jwtCrypto.js");
const { isNewerVersion } = require("../electron/updater.js");

test("SSRF guard blocks all private, metadata, mapped-IPv6, and restricted ports on Cloud", async () => {
  const blockedIps = [
    "127.0.0.1",
    "10.0.0.1",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.1.1",
    "169.254.169.254",
    "0.0.0.0",
    "::1",
    "fc00::1",
    "fd00:ec2::254",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
  ];
  for (const ip of blockedIps) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected ${ip} to be private/reserved`);
  }
  assert.equal(isPrivateOrReservedIp("1.1.1.1"), false);
  assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);

  const blockedUrls = [
    "http://127.0.0.1:3001/api",
    "http://localhost:8080/health",
    "http://169.254.169.254/latest/meta-data/",
    "http://metadata.google.internal/computeMetadata/v1/",
    "http://[::1]:3000/",
    "http://[::ffff:127.0.0.1]/",
    "http://1.1.1.1:22/",
    "http://1.1.1.1:6379/",
    "file:///etc/passwd",
  ];
  for (const url of blockedUrls) {
    await assert.rejects(
      validateAndResolveTarget(url, false),
      (err) => err && (err.code === "SSRF_BLOCKED" || err.code === "INVALID_TARGET"),
      `Expected ${url} to be blocked in cloud mode`
    );
  }

  // Desktop mode allows localhost HTTP development targets
  const localEndpoint = await validateAndResolveTarget("http://127.0.0.1:3001/health", true);
  assert.equal(localEndpoint.pinnedIp, "127.0.0.1");
  assert.equal(localEndpoint.family, 4);
});

test("Vault AES-256-GCM encryption keeps Zero-Knowledge envelope and rejects wrong passphrases", async () => {
  const plaintext = {
    version: 1,
    activeEnv: "Production",
    environments: {
      Production: [{ id: "1", key: "STRIPE_SECRET", value: "sk_live_topsecret_999" }],
      Staging: [],
      Local: [],
    },
    updatedAt: "2026-12-02T00:00:00.000Z",
  };

  const passphrase = "DevVault-Strong-Passphrase!2026";
  const envelope = await encryptVaultData(plaintext, passphrase);
  assert.equal(envelope.format, "devvault-aes-256-gcm");
  assert.equal(envelope.iterations, 210_000);
  assert.ok(envelope.salt.length > 10);
  assert.ok(envelope.iv.length > 10);
  assert.ok(envelope.ciphertext.length > 20);

  const serializedEnvelope = JSON.stringify(envelope);
  assert.equal(serializedEnvelope.includes("sk_live_topsecret_999"), false);
  assert.equal(serializedEnvelope.includes(passphrase), false);

  const decrypted = await decryptVaultData(envelope, passphrase);
  assert.equal(decrypted.environments.Production[0].value, "sk_live_topsecret_999");

  await assert.rejects(decryptVaultData(envelope, "wrong-passphrase"));

  const parsedEnv = parseDotEnv("export API_KEY=\"secret_val\"\n# comment\nPORT=3001");
  assert.equal(parsedEnv.length, 2);
  assert.equal(parsedEnv[0].key, "API_KEY");
  assert.equal(parsedEnv[0].value, "secret_val");
  assert.equal(
    resolveTemplateString("Bearer {{API_KEY}}", { API_KEY: "abc123" }),
    "Bearer abc123"
  );
});

test("cURL parser and Postman v2.1 codec round-trip requests cleanly", () => {
  const curl = [
    "curl -X POST 'https://api.magixa.tech/v2/audit?full=true' \\",
    "  -H 'Authorization: Bearer my_secret_token' \\",
    "  -H 'Content-Type: application/json' \\",
    "  -d '{\"domain\":\"github.com\"}'",
  ].join("\n");

  const parsedCurl = parseCurlCommand(curl);
  assert.equal(parsedCurl.method, "POST");
  assert.equal(parsedCurl.url, "https://api.magixa.tech/v2/audit");
  assert.deepEqual(
    parsedCurl.params.map((p) => [p.key, p.value]),
    [["full", "true"]]
  );
  assert.equal(parsedCurl.auth.mode, "bearer");
  assert.equal(parsedCurl.auth.bearerToken, "my_secret_token");
  assert.equal(parsedCurl.headers[0].key, "Content-Type");
  assert.equal(parsedCurl.body, '{"domain":"github.com"}');

  const postmanJson = exportPostmanCollection([parsedCurl], "Magixa Suite");
  const reimported = importPostmanCollection(postmanJson);
  assert.equal(reimported.length, 1);
  assert.equal(reimported[0].method, "POST");
  assert.equal(reimported[0].url, "https://api.magixa.tech/v2/audit");
  assert.equal(reimported[0].auth.bearerToken, "my_secret_token");
  assert.equal(reimported[0].params[0].key, "full");
});

test("Assertions evaluator and Response diff compute accurate results", () => {
  const baseResp = {
    ok: true,
    status: 200,
    statusText: "OK",
    httpVersion: "1.1",
    finalUrl: "https://api.example.com/repo",
    redirects: [],
    ttfbMs: 42,
    totalMs: 95,
    sizeBytes: 120,
    contentType: "application/json",
    isJson: true,
    headers: { "content-type": "application/json; charset=utf-8" },
    bodyText: JSON.stringify({ repo: "devvault", stars: 100, owner: { login: "magixa" } }),
    truncated: false,
    executedAt: "2026-12-02T00:00:00.000Z",
  };
  const nextResp = {
    ...baseResp,
    totalMs: 120,
    sizeBytes: 128,
    bodyText: JSON.stringify({ repo: "devvault", stars: 250, owner: { login: "magixa" } }),
    executedAt: "2026-12-02T00:01:00.000Z",
  };

  const results = evaluateAssertions(baseResp, [
    { id: "1", kind: "status_eq", target: "", expected: "200", enabled: true },
    { id: "2", kind: "latency_lt", target: "", expected: "500", enabled: true },
    { id: "3", kind: "json_path_eq", target: "owner.login", expected: "magixa", enabled: true },
    { id: "4", kind: "header_contains", target: "content-type", expected: "json", enabled: true },
  ]);
  assert.equal(results.every((r) => r.passed), true);

  const diff = computeResponseDiff(baseResp, nextResp);
  assert.equal(diff.addedCount, 1);
  assert.equal(diff.removedCount, 1);
  assert.equal(diff.totalDeltaMs, 25);
  assert.equal(diff.sizeDeltaBytes, 8);
});

test("Crypto Lab supports UTF-8 encodings, CSPRNG, HS256, RS256, ES256, and updater semver", async () => {
  const sample = "DevVault حماية 2026!";
  assert.equal(decodeBase64Utf8(encodeBase64Utf8(sample)), sample);
  assert.equal(decodeBase64UrlUtf8(encodeBase64UrlUtf8(sample)), sample);
  assert.equal(decodeUrlComponentSafe(encodeUrlComponentSafe(sample)), sample);

  assert.match(
    generateUuidV4(),
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  );
  assert.match(generateSecureSecret(32, "api-key"), /^dv_live_[A-Za-z0-9_-]+$/);
  assert.equal(generateSecureSecret(16, "hex").length, 32);

  const hsToken = await signJwt({ sub: "u1", exp: 9999999999 }, "secret123", "HS256");
  const hsOk = await verifyJwtHmac(hsToken, "secret123");
  assert.equal(hsOk.verified, true);
  const hsBad = await verifyJwtHmac(hsToken, "wrong");
  assert.equal(hsBad.verified, false);

  const rsaDemo = await generateDemoAsymmetricJwt("RS256");
  const rsaOk = await verifyJwtAsymmetric(rsaDemo.token, rsaDemo.publicKeyPem);
  assert.equal(rsaOk.verified, true);

  const ecDemo = await generateDemoAsymmetricJwt("ES256");
  const ecOk = await verifyJwtAsymmetric(ecDemo.token, ecDemo.publicKeyPem);
  assert.equal(ecOk.verified, true);

  assert.equal(isNewerVersion("v2.0.1", "2.0.0"), true);
  assert.equal(isNewerVersion("2.0.0", "2.0.0"), false);
});
