import assert from "node:assert/strict";
import { test } from "node:test";
import { fixtureSessions } from "./n8n06-sessions.mjs";

test("renews expiring fixture tokens once and uses the rotated refresh token next time", async () => {
  let clock = 0;
  const calls = [];
  const session = i => ({ accessToken: `access-${i}`, refreshToken: `refresh-${i}`, expiresIn: 300 });
  const { trackSession, resolveToken } = fixtureSessions(async token => {
    calls.push(token);
    return session(calls.length);
  }, () => clock);
  const { accessToken } = trackSession(session(0));
  assert.equal(await resolveToken(accessToken), "access-0");
  clock = 301000;
  assert.deepEqual(await Promise.all([resolveToken(accessToken), resolveToken(accessToken)]), ["access-1", "access-1"]);
  assert.equal(await resolveToken("negative-case-token"), "negative-case-token");
  clock = 602000;
  assert.equal(await resolveToken(accessToken), "access-2");
  assert.deepEqual(calls, ["refresh-0", "refresh-1"]);
});
