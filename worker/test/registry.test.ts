// A hub from before device keys keeps its devices, without the device tokens and installer codes
// it stored for them.
import { env, runInDurableObject } from "cloudflare:test";
import { expect, it } from "vitest";
import { Registry } from "../src/registry";

it("drops the old token and code columns and keeps the rows", async () => {
  await runInDurableObject(env.HUB.getByName("old-hub"), (_, state) => {
    const sql = state.storage.sql;
    sql.exec("DROP TABLE devices");
    sql.exec("CREATE TABLE devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL, " +
      "state TEXT, state_at INTEGER, connected_at INTEGER, version TEXT, claim_hash TEXT, claim_until INTEGER, " +
      "disconnected_at INTEGER, public_key TEXT)");
    sql.exec("INSERT INTO devices (id, name, token_hash, public_key) VALUES ('till', 'Till', '', 'k1')");
    const devices = new Registry(sql);
    const columns = sql.exec<{ name: string }>("PRAGMA table_info(devices)").toArray().map((c) => c.name);
    expect(columns).toEqual(["id", "name", "state", "state_at", "connected_at", "version", "disconnected_at", "public_key"]);
    expect(devices.get("till")).toMatchObject({ name: "Till", public_key: "k1" });
    devices.putWithKey("till-2", "Till 2", "k2");
    expect(devices.byKey("k2")?.id).toBe("till-2");
  });
});
