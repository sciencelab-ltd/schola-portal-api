import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApp } from "../../src/app.ts";
import { createDatabase } from "../../src/db/database.ts";
import { testConfig } from "../support.ts";

const trusted = await generateKeyPair("RS256");
const attacker = await generateKeyPair("RS256");

// Stands in for https://<team>.cloudflareaccess.com.
const team = createServer(async (req, res) => {
  if (req.url !== "/cdn-cgi/access/certs") return res.writeHead(404).end();
  const key = { ...(await exportJWK(trusted.publicKey)), kid: "test", alg: "RS256" };
  return res.end(JSON.stringify({ keys: [key] }));
});
let issuer = "";
beforeAll(async () => {
  await once(team.listen(0, "127.0.0.1"), "listening");
  issuer = `http://127.0.0.1:${(team.address() as AddressInfo).port}`;
});
afterAll(() => team.close());

const now = () => Math.floor(Date.now() / 1000);

function sign(change: { key?: CryptoKey; aud?: string; iss?: string; exp?: number } = {}) {
  return new SignJWT({ email: "admin@example.invalid" })
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setAudience(change.aud ?? "admin-app")
    .setIssuer(change.iss ?? issuer)
    .setIssuedAt(now() - 600)
    .setExpirationTime(change.exp ?? now() + 60)
    .sign(change.key ?? trusted.privateKey);
}

function requestAdmin(token?: string, env: Record<string, string> = {}) {
  const config = testConfig({ CF_ACCESS_TEAM_URL: issuer, CF_ACCESS_AUD: "admin-app", ...env });
  const headers = token ? { "Cf-Access-Jwt-Assertion": token } : {};
  return createApp(config, createDatabase(config.DATABASE_URL)).request("/api/v1/admin/x", {
    headers,
  });
}

test("a valid token reaches the admin routes", async () => {
  // No admin route exists yet, so passing the check ends in 404.
  expect((await requestAdmin(await sign())).status).toBe(404);
});

test.each([
  ["no token", async () => undefined],
  ["something that is not a token", async () => "x"],
  ["a wrong signature", () => sign({ key: attacker.privateKey })],
  ["the audience of another application", () => sign({ aud: "cms-app" })],
  ["another issuer", () => sign({ iss: "https://other.example.invalid" })],
  ["an expired token", () => sign({ exp: now() - 1 })],
])("%s is refused", async (_name, token) => {
  const response = await requestAdmin(await token());
  expect(response.status).toBe(401);
  expect(response.headers.get("Content-Type")).toBe("application/problem+json");
});

test("without a configured audience every token is refused", async () => {
  expect((await requestAdmin(await sign(), { CF_ACCESS_AUD: "" })).status).toBe(401);
});
