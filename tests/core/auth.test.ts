import { sql } from "kysely";
import { expect, test, vi } from "vitest";
import { createApp } from "../../src/app.ts";
import { createAccount, createAuth } from "../../src/core/auth.ts";
import { logger } from "../../src/core/logger.ts";
import { migratedDatabase, testConfig } from "../support.ts";

const config = testConfig();
const account = { username: "hs.10a1.07", password: "mat-khau-gia-de-test" };

async function setup() {
  const { db } = await migratedDatabase();
  const app = createApp(config, db);
  const post = (path: string, body: object, headers: Record<string, string> = {}) =>
    app.request(`${config.APP_URL}/api/auth${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: config.APP_URL, ...headers },
      body: JSON.stringify(body),
    });
  const countUsers = async () =>
    Number((await sql<{ n: string }>`select count(*) n from "user"`.execute(db)).rows[0]?.n);
  return { app, db, post, countUsers };
}

const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

test("public sign-up is closed and does not tell whether a username exists", async () => {
  const { db, post, countUsers } = await setup();
  await db.transaction().execute((trx) => createAccount(trx, config, account));
  for (const username of [account.username, "hs.10a1.08"]) {
    const email = "a@student.invalid";
    const response = await post("/sign-up/email", { ...account, username, name: "A", email });
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Not Found");
    expect(response.headers.get("X-Request-ID")).toBeTruthy();
    expect((await post("/is-username-available", { username })).status).toBe(404);
  }
  expect(await countUsers()).toBe(1);
});

test("the log of Better Auth leaves out what the browser sent", async () => {
  const { db } = await setup();
  const log = vi.spyOn(logger, "error");
  const context = await createAuth(db, config).$context;
  context.logger.error("Invalid callbackURL: https://other.invalid/?token=hunter2");
  expect(log).toHaveBeenLastCalledWith(expect.anything(), "Invalid callbackURL");
  const err = new Error("the database is gone");
  context.logger.error(err as unknown as string);
  expect(log).toHaveBeenLastCalledWith(expect.objectContaining({ err }), "Error");
  log.mockRestore();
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
  const session = await app.request(`${config.APP_URL}/api/auth/get-session`, {
    headers: { cookie: cookieOf(login) },
  });
  expect(await session.json()).toMatchObject({
    user: {
      id,
      username: account.username,
      email: expect.stringMatching(/@student\.invalid$/),
    },
  });
});

test("a signed-in student cannot replace the assigned username, name or image", async () => {
  const { db, post } = await setup();
  await db.transaction().execute((trx) => createAccount(trx, config, account));
  const cookie = cookieOf(await post("/sign-in/username", account));
  for (const change of [
    { username: "nguyen.van.a" },
    { displayUsername: "Nguyễn Văn A" },
    { name: "Nguyễn Văn A", image: "https://other.invalid/a.png" },
  ]) {
    expect((await post("/update-user", change, { cookie })).status).toBe(404);
  }
  const users = sql`select "username", "displayUsername", "name", "image" from "user"`;
  const { rows } = await users.execute(db);
  const { username } = account;
  expect(rows).toEqual([{ username, displayUsername: username, name: username, image: null }]);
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
