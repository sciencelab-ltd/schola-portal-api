import { sql } from "kysely";
import { expect, test } from "vitest";
import { createApp } from "../../src/app.ts";
import { createAccount } from "../../src/core/auth.ts";
import { migratedDatabase, testConfig } from "../support.ts";

const config = testConfig();
const account = { username: "hs.10a1.07", password: "mat-khau-gia-de-test" };

async function setup() {
  const { db } = await migratedDatabase();
  const app = createApp(config, db);
  const post = (path: string, body: object) =>
    app.request(`${config.APP_URL}/api/auth${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: config.APP_URL },
      body: JSON.stringify(body),
    });
  const countUsers = async () =>
    Number((await sql<{ n: string }>`select count(*) n from "user"`.execute(db)).rows[0]?.n);
  return { app, db, post, countUsers };
}

test("public sign-up is closed", async () => {
  const { post, countUsers } = await setup();
  const response = await post("/sign-up/email", {
    ...account,
    name: "A",
    email: "a@student.invalid",
  });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ code: "EMAIL_PASSWORD_SIGN_UP_DISABLED" });
  expect(response.headers.get("X-Request-ID")).toBeTruthy();
  expect(await countUsers()).toBe(0);
});

test("nobody can ask whether a username exists", async () => {
  const { post } = await setup();
  expect((await post("/is-username-available", { username: account.username })).status).toBe(404);
});

test("an account made without an email signs in and has a session", async () => {
  const { app, db, post } = await setup();
  const id = await db.transaction().execute((trx) => createAccount(trx, config, account));

  expect((await post("/sign-in/username", { ...account, password: "sai-mat-khau" })).status).toBe(
    401,
  );
  const login = await post("/sign-in/username", account);
  expect(login.status).toBe(200);
  expect(login.headers.get("Set-Cookie")).toContain("HttpOnly");
  const cookie = login.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const session = await app.request(`${config.APP_URL}/api/auth/get-session`, {
    headers: { cookie },
  });
  expect(await session.json()).toMatchObject({
    user: {
      id,
      username: account.username,
      email: expect.stringMatching(/@student\.invalid$/),
    },
  });
});

test("an account disappears with the transaction that created it", async () => {
  const { db, countUsers } = await setup();
  const failed = db.transaction().execute(async (trx) => {
    await createAccount(trx, config, account);
    throw new Error("the invitation was already used");
  });
  await expect(failed).rejects.toThrow("already used");
  expect(await countUsers()).toBe(0);
});
