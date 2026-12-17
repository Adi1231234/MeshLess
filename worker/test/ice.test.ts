// TURN is an extra: when Cloudflare's TURN service cannot be reached, peers still get STUN.
import { afterEach, expect, it, vi } from "vitest";
import { iceServers } from "../src/ice";

const withTurn = { TURN_KEY_ID: "key", TURN_KEY_TOKEN: "token" };
afterEach(() => { vi.restoreAllMocks(); });

it("gives the STUN servers when the TURN service cannot be reached", async () => {
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Network connection lost."));
  const servers = await iceServers(withTurn);
  expect(servers).toHaveLength(1);
  expect(servers[0].urls[0]).toMatch(/^stun:/);
});

it("adds TURN's servers with credentials, not its STUN entry", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ iceServers: [
    { urls: ["stun:stun.cloudflare.com:3478"] },
    { urls: ["turn:turn.cloudflare.com:3478"], username: "u", credential: "c" },
  ] }));
  expect((await iceServers(withTurn)).map((s) => s.urls[0])).toEqual(["stun:stun.cloudflare.com:3478", "turn:turn.cloudflare.com:3478"]);
});
