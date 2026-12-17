// The one-time code of a new PC's installer: it buys the PC's token once, never a second token for
// someone who read the code later, and nothing after a day.
import { SELF, env, runInDurableObject } from "cloudflare:test";
import { expect, it } from "vitest";
import { asClient, connectDevice, HUB } from "./lib/hub";

/** A new PC's id and its installer's code, read from the file the site hands out. */
async function newInstaller(name: string): Promise<{ id: string; code: string }> {
  const made = await SELF.fetch(`${HUB}/api/installer`, { method: "POST", headers: asClient, body: JSON.stringify({ name }) });
  const script = await made.text();
  const value = (variable: string) => new RegExp(`^\\$${variable} = '([^']+)'$`, "m").exec(script)?.[1] ?? "";
  return { id: value("DeviceId"), code: value("ClaimCode") };
}

const claimWith = (id: string, code: string) =>
  SELF.fetch(`${HUB}/api/devices/claim?id=${id}`, { method: "POST", headers: { Authorization: `Bearer ${code}` } });

it("gives the token once, and the code is dead after it", async () => {
  const { id, code } = await newInstaller("Once");
  const first = await claimWith(id, code);
  expect(first.status).toBe(200);
  const { token } = await first.json<{ token: string }>();
  expect((await claimWith(id, code)).status).toBe(401);
  // The refused trade replaced nothing: the first token still lets the PC in.
  const socket = await connectDevice(id, token);
  socket.accept();
  socket.close();
});

it("gives a token to only one of two trades of the same code at once", async () => {
  const { id, code } = await newInstaller("Race");
  const statuses = (await Promise.all([claimWith(id, code), claimWith(id, code)])).map((r) => r.status);
  expect(statuses.sort()).toEqual([200, 401]);
});

it("refuses a wrong code, no code, and a code past its day", async () => {
  const { id, code } = await newInstaller("Expired");
  expect((await claimWith(id, "not-the-code")).status).toBe(401);
  expect((await claimWith(id, "")).status).toBe(401);
  await runInDurableObject(env.HUB.getByName("hub"), (_hub, state) => {
    state.storage.sql.exec("UPDATE devices SET claim_until = ? WHERE id = ?", Date.now() - 1, id);
  });
  expect((await claimWith(id, code)).status).toBe(401);
});
