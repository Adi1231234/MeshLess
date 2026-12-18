// A new PC from the site end to end, on the hub's own address: the installer carries a code, never
// a token; the code buys the PC's token; once the PC has connected the code is dead. Or, with
// INSTALLER "approval", it carries no secret at all and the PC asks to join.
import { env, SELF } from "cloudflare:test";
import { expect, it } from "vitest";
import worker from "../src/index";

const HUB = "https://hub.example.workers.dev";
const asClient = { Authorization: "Bearer test-client-token" };

const claimWith = (id: string, code: string) =>
  SELF.fetch(`${HUB}/api/devices/claim?id=${id}`, { method: "POST", headers: { Authorization: `Bearer ${code}` } });

const connect = (id: string, token: string) =>
  SELF.fetch(`${HUB}/ws/device?id=${id}&v=test`, { headers: { Upgrade: "websocket", Authorization: `Bearer ${token}` } });

it("hands out a code that buys the PC's token until the PC connects", async () => {
  const made = await SELF.fetch(`${HUB}/api/installer`, {
    method: "POST", headers: asClient, body: JSON.stringify({ name: "Front desk" }),
  });
  expect(made.headers.get("Content-Disposition")).toContain('filename="MeshLess-front-desk.ps1"');
  const script = await made.text();
  expect(script).not.toMatch(/^\$DeviceToken = '/m);
  const code = script.match(/^\$ClaimCode = '([^']+)'$/m)?.[1] ?? "";
  expect(code).not.toBe("");
  expect(script).toMatch(/^\$AdminKey = @\('ssh-ed25519 AAAAtest operator'\)$/m);

  expect((await claimWith("front-desk", "not-the-code")).status).toBe(401);
  const { token } = await (await claimWith("front-desk", code)).json<{ token: string }>();
  const socket = await connect("front-desk", token);
  expect(socket.status).toBe(101);
  socket.webSocket?.accept();
  socket.webSocket?.close();

  expect((await claimWith("front-desk", code)).status).toBe(401);
});

it("hands out an installer with no secret, and adds no PC, in approval mode", async () => {
  const approval = { ...env, INSTALLER: "approval" };
  const ask = (init: RequestInit = {}) => worker.fetch(new Request(`${HUB}/api/installer`, { ...init, headers: asClient }), approval);
  expect(await (await ask()).json()).toEqual({ mode: "approval" });
  expect(await (await SELF.fetch(`${HUB}/api/installer`, { headers: asClient })).json()).toEqual({ mode: "code" });

  const before = await (await SELF.fetch(`${HUB}/api/devices`, { headers: asClient })).json<unknown[]>();
  const made = await ask({ method: "POST", body: "{}" });
  expect(made.headers.get("Content-Disposition")).toContain('filename="MeshLess-setup.ps1"');
  const script = await made.text();
  expect(script).not.toMatch(/^\$(ClaimCode|DeviceToken|DeviceId) = /m);
  expect(script).toMatch(/^\$Hub = 'https:\/\/hub\.example\.workers\.dev'$/m);
  expect(script).toMatch(/^\$AdminKey = @\('ssh-ed25519 AAAAtest operator'\)$/m);
  expect(await (await SELF.fetch(`${HUB}/api/devices`, { headers: asClient })).json()).toHaveLength(before.length);
});
