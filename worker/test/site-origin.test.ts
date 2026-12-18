// Access's sign-in cookie goes with requests from any web site (SameSite=None, its default), so
// on the site's address only the site's own pages may change anything or open a client socket.
import { env } from "cloudflare:test";
import { beforeAll, expect, it } from "vitest";
import worker from "../src/index";
import { ACCESS, signedIn } from "./lib/access";
import { enrollDevice } from "./lib/keys";

const SITE = `https://${ACCESS.SITE_HOST}`;
let token = "";
beforeAll(async () => {
  token = await signedIn();
  await enrollDevice("till");
});

const ask = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
  worker.fetch(new Request(`${SITE}${path}`, {
    ...init, headers: { "Cf-Access-Jwt-Assertion": token, ...init.headers },
  }), { ...env, ...ACCESS });

const renameFrom = (origin: string) =>
  ask("/api/devices?id=till", { method: "PATCH", headers: { Origin: origin }, body: JSON.stringify({ name: "Till" }) });

it("refuses a change asked for by another site's page", async () => {
  const refused = await renameFrom("https://elsewhere.example.net");
  expect(refused.status).toBe(403);
  const uninstall = await ask("/api/devices/uninstall?id=till", { method: "POST" });
  expect(uninstall.status).toBe(403);
  const socket = await ask("/ws/client", { headers: { Upgrade: "websocket", Origin: "https://elsewhere.example.net" } });
  expect(socket.status).toBe(403);
});

it("takes the site's own requests", async () => {
  expect((await renameFrom(SITE)).status).toBe(200);
  expect((await ask("/api/devices")).status).toBe(200);
  const socket = await ask("/ws/client", { headers: { Upgrade: "websocket", Origin: SITE } });
  expect(socket.status).toBe(101);
  socket.webSocket?.accept();
  socket.webSocket?.close();
});

it("refuses a request that did not come through Access", async () => {
  const unsigned = await worker.fetch(new Request(`${SITE}/api/devices`), { ...env, ...ACCESS });
  expect(unsigned.status).toBe(401);
});
