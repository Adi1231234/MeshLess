import assert from "node:assert/strict";
import { test } from "node:test";
import { comeBack } from "./come-back.js";

const pc = (fields) => ({ id: "pc", online: false, state: null, connectedAt: "2026-01-01T00:00:00.000Z", ...fields });

// A hub that gives `latest` first and then each of `arrivals` in turn, noting what was waited for.
function hub(latest, ...arrivals) {
  const waited = [];
  return {
    waited,
    latest: async () => latest,
    arrival: async (since) => (waited.push(since), arrivals.shift()),
  };
}

const tries = (...results) => {
  const attempt = async () => {
    attempt.count++;
    if (!results.shift()) throw new Error("no path");
  };
  attempt.count = 0;
  return attempt;
};

test("the PC's service restarted: it waits for the PC's next connection and tries once", async () => {
  const back = pc({ online: true, connectedAt: "2026-01-01T00:01:00.000Z" });
  const h = hub(pc(), back);
  const attempt = tries(true);
  assert.equal(await comeBack(h, attempt, () => true), true);
  assert.deepEqual(h.waited, ["2026-01-01T00:00:00.000Z"]);
  assert.equal(attempt.count, 1);
});

test("still listed as connected through the socket it is leaving: it waits for a newer one", async () => {
  const h = hub(pc({ online: true }), pc({ online: true, connectedAt: "2026-01-01T00:02:00.000Z" }));
  const attempt = tries(false, true);
  assert.equal(await comeBack(h, attempt, () => true), true);
  assert.deepEqual(h.waited, ["2026-01-01T00:00:00.000Z"]);
  assert.equal(attempt.count, 2);
});

test("only this network dropped: the PC never left and the screen comes back at once", async () => {
  const h = hub(pc({ online: true }));
  assert.equal(await comeBack(h, tries(true), () => true), true);
  assert.deepEqual(h.waited, []);
});

for (const [why, record] of [
  ["gone from the list", undefined],
  ["being removed", pc({ online: true, state: "removing" })],
  ["uninstalled at the PC", pc({ state: "uninstalled" })],
  ["enrolled again", pc({ connectedAt: null })],
]) {
  test(`a PC ${why} is not waited for`, async () => {
    const attempt = tries(true);
    assert.equal(await comeBack(hub(record), attempt, () => true), false);
    assert.equal(attempt.count, 0);
  });
}

test("the time to wait ran out", async () => {
  assert.equal(await comeBack(hub(pc()), tries(true), () => true), false);
});

test("closed here meanwhile: nothing more is tried", async () => {
  let wanted = true;
  const h = hub(pc({ online: true }), pc({ online: true }));
  const attempt = async () => {
    wanted = false;
    throw new Error("closed");
  };
  assert.equal(await comeBack(h, attempt, () => wanted), false);
  assert.deepEqual(h.waited, []);
});
