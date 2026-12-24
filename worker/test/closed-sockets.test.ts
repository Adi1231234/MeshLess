// A socket the hub closed stays listed by the runtime until its peer answers the close, which a
// peer whose connection died never does: such a socket is not the device's any more.
import { SELF } from "cloudflare:test";
import { expect, it } from "vitest";
import { fromSite, signedIn } from "./lib/access";
import { asClient, heard, HUB, listDevice, listen } from "./lib/hub";
import { connectDevice, enrollDevice, keyHeader } from "./lib/keys";

it("passes a client's offer to the device's new socket while its old one never answered", async () => {
  const k = await enrollDevice("pc-back");
  await connectDevice("pc-back", k); // its connection died: it never answers the hub's close
  const ws = await connectDevice("pc-back", k);
  const device = listen(ws);
  const reply = await SELF.fetch(`${HUB}/ws/client`, { headers: { ...asClient, Upgrade: "websocket" } });
  const client = listen(reply.webSocket!);
  reply.webSocket!.send(JSON.stringify({ to: "device:pc-back", type: "offer", session: "s1" }));
  await heard({ ws, got: device }, () => true);
  expect(device.map((m) => JSON.parse(m).type)).toEqual(["offer"]);
  expect(client).toEqual([]);
});

it("tells the device's new socket to uninstall while its old one never answered", async () => {
  const k = await enrollDevice("pc-gone");
  await connectDevice("pc-gone", k);
  const ws = await connectDevice("pc-gone", k);
  const device = listen(ws);
  const asked = await fromSite(await signedIn(), "/api/devices/uninstall?id=pc-gone", { method: "POST" });
  expect(asked.status).toBe(200);
  await heard({ ws, got: device }, () => true);
  expect(device.map((m) => JSON.parse(m).type)).toEqual(["uninstall"]);
});

it("lists a device as offline once the hub closed its only socket", async () => {
  const k = await enrollDevice("pc-left");
  await connectDevice("pc-left", k);
  expect((await listDevice("pc-left"))?.online).toBe(true);
  const left = await SELF.fetch(`${HUB}/api/uninstalled?id=pc-left`, {
    method: "POST", headers: await keyHeader(k, "pc-left"),
  });
  expect(left.status).toBe(200);
  expect((await listDevice("pc-left"))?.online).toBe(false);
});
