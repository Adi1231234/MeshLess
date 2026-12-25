// A hub made before a column was added keeps its devices and gets the column.
import { env, runInDurableObject } from "cloudflare:test";
import { expect, it } from "vitest";
import { Registry } from "../src/registry";

it("adds the columns an older hub lacks and keeps its rows", async () => {
  await runInDurableObject(env.HUB.getByName("old-hub"), (_, state) => {
    const sql = state.storage.sql;
    sql.exec("DROP TABLE devices");
    sql.exec("CREATE TABLE devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, state TEXT, state_at INTEGER)");
    sql.exec("INSERT INTO devices (id, name) VALUES ('till', 'Till')");
    const devices = new Registry(sql);
    expect(devices.get("till")).toEqual({ id: "till", name: "Till", state: null, state_at: null,
      connected_at: null, version: null, disconnected_at: null, public_key: null, computer: null });
    devices.putWithKey("till-2", "Till 2", "k2");
    expect(devices.byKey("k2")?.id).toBe("till-2");
  });
});
