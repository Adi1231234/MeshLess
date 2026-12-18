// A new PC from the site, on the hub's own address: the installer carries no secret and adds no
// PC; once installed, the PC asks to join and the site approves it (enroll-*.test.ts).
import { env, SELF } from "cloudflare:test";
import { expect, it } from "vitest";
import worker from "../src/index";
import { asClient, HUB } from "./lib/hub";

const devices = async () => (await SELF.fetch(`${HUB}/api/devices`, { headers: asClient })).json<unknown[]>();

it("hands out an installer with no secret, and adds no PC", async () => {
  const before = await devices();
  const made = await SELF.fetch(`${HUB}/api/installer`, { method: "POST", headers: asClient, body: "{}" });
  expect(made.headers.get("Content-Disposition")).toContain('filename="MeshLess-setup.ps1"');
  const script = await made.text();
  expect(script).not.toMatch(/^\$(ClaimCode|DeviceToken|DeviceId) = /m);
  expect(script).toMatch(/^\$Hub = 'https:\/\/hub\.example\.workers\.dev'$/m);
  expect(script).toMatch(/^\$AdminKey = @\('ssh-ed25519 AAAAtest operator'\)$/m);
  expect(await devices()).toHaveLength(before.length);
});

it("hands out none until the hub knows its address and the admin keys", async () => {
  const bare = { ...env, DEVICE_HUB: undefined };
  const made = await worker.fetch(new Request(`${HUB}/api/installer`, { method: "POST", headers: asClient }), bare);
  expect(made.status).toBe(503);
});
