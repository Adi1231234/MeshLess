// The one-time code of a new PC's installer: what it trades for, and when it stops working.
import { describe, expect, it } from "vitest";
import { CODE_LIFETIME_MS, claim } from "../src/claim/claim";
import { sha256 } from "../src/auth";
import type { Device, Registry } from "../src/registry";

async function deviceWithCode(code: string, until: number): Promise<Device> {
  return {
    id: "pc-1", name: "pc-1", token_hash: "", state: null, state_at: null, connected_at: null, version: null,
    claim_hash: await sha256(code), claim_until: until,
  };
}

// Only the two calls claim() makes, over one device kept in memory.
function registryOf(device: Device): Registry {
  return {
    get: (id: string) => (id === device.id ? device : undefined),
    setToken: (_id: string, hash: string) => { device.token_hash = hash; },
  } as unknown as Registry;
}

const trade = (registry: Registry, code: string) =>
  claim(registry, new Request("https://hub/api/devices/claim?id=pc-1", {
    method: "POST", headers: { Authorization: `Bearer ${code}` },
  }), "pc-1");

describe("claim", () => {
  it("gives a token for the code, a new one each time, and keeps only its hash", async () => {
    const device = await deviceWithCode("right", Date.now() + CODE_LIFETIME_MS);
    const registry = registryOf(device);
    const first = await (await trade(registry, "right")).json<{ token: string }>();
    expect(device.token_hash).toBe(await sha256(first.token));
    const second = await (await trade(registry, "right")).json<{ token: string }>();
    expect(second.token).not.toBe(first.token);
    expect(device.token_hash).toBe(await sha256(second.token));
  });

  it("refuses a wrong code, an expired one, and one the PC has connected past", async () => {
    const live = await deviceWithCode("right", Date.now() + CODE_LIFETIME_MS);
    expect((await trade(registryOf(live), "wrong")).status).toBe(401);
    expect((await trade(registryOf(live), "")).status).toBe(401);
    const expired = await deviceWithCode("right", Date.now() - 1);
    expect((await trade(registryOf(expired), "right")).status).toBe(401);
    const used = { ...live, claim_hash: null, claim_until: null };
    expect((await trade(registryOf(used), "right")).status).toBe(401);
    expect(live.token_hash).toBe("");
  });
});
