import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { AGAIN_MS, comeBack } from "./come-back.js";

const pc = (fields) => ({ id: "pc", online: false, state: null, connectedAt: "2026-01-01T00:00:00.000Z", ...fields });
const later = (minute, fields) => pc({ online: true, connectedAt: `2026-01-01T00:0${minute}:00.000Z`, ...fields });

// The clock moves only when a test moves it, so a wait is exact however busy the computer is.
beforeEach(() => { mock.timers.reset(); mock.timers.enable({ apis: ["Date"] }); });

// A hub whose list shows `latest`, then pushes each of `pushes` ({record, fresh}) in turn, at
// once. The waits it was asked for are kept.
// `h.push(record)` stands for a list pushed while a try is under way.
function hub(latest, ...pushes) {
  const h = { asked: 0, waits: [], latest: () => latest, watching: new Set() };
  h.next = async (wait) => (h.asked++, h.waits.push(wait), pushes.shift());
  h.watch = (seen) => (h.watching.add(seen), () => h.watching.delete(seen));
  h.push = (record) => h.watching.forEach((seen) => seen(record));
  return h;
}

// A try that never connects by itself: it ends only when its signal is aborted.
const hangs = (signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));

const tries = (...results) => {
  const attempt = async () => {
    attempt.count++;
    if (!results.shift()) throw new Error("no path");
  };
  attempt.count = 0;
  return attempt;
};

test("the PC's service restarted: it waits for the PC's next connection and tries once", async () => {
  const h = hub(pc(), { record: later(1) });
  const attempt = tries(true);
  assert.equal(await comeBack(h, attempt, () => true), true);
  assert.equal(h.asked, 1);
  assert.equal(attempt.count, 1);
});

test("still listed through the socket it is leaving: it waits for a newer connection", async () => {
  const h = hub(pc({ online: true }), { record: pc() }, { record: later(2) });
  const attempt = tries(false, true);
  assert.equal(await comeBack(h, attempt, () => true), true);
  assert.equal(h.asked, 2);
  assert.equal(attempt.count, 2);
});

test("a change to another PC, pushed before the wait is over, is no reason to try again", async () => {
  const h = hub(pc({ online: true }), { record: pc({ online: true }) }, { record: later(3) });
  const next = h.next;
  h.next = (wait) => (mock.timers.tick(400), next(wait));
  const attempt = tries(false, true);
  assert.equal(await comeBack(h, attempt, () => true), true);
  assert.equal(attempt.count, 2);
  assert.deepEqual(h.waits, [AGAIN_MS[0], AGAIN_MS[0] - 400]); // then what is left of it
});

test("only the direct path dropped: the same connection is tried again, waiting longer each time", async () => {
  const same = pc({ online: true });
  const h = hub(same, ...Array(5).fill({ record: same, due: true }));
  const attempt = tries(false, false, false, false, false, true);
  assert.equal(await comeBack(h, attempt, () => true), true);
  assert.equal(attempt.count, 6);
  assert.deepEqual(h.waits, [...AGAIN_MS, AGAIN_MS.at(-1)]);
});

test("a PC that went offline is waited for without a timer, and its new connection starts over", async () => {
  const h = hub(pc({ online: true }), { record: pc() }, { record: later(6) }, { record: later(6), due: true });
  const attempt = tries(false, false, true);
  assert.equal(await comeBack(h, attempt, () => true), true);
  assert.deepEqual(h.waits, [AGAIN_MS[0], undefined, AGAIN_MS[0]]);
});

test("only this network dropped: the PC never left, so it tries at once", async () => {
  const h = hub(pc({ online: true }));
  assert.equal(await comeBack(h, tries(true), () => true), true);
  assert.equal(h.asked, 0);
});

test("this network came back (a fresh list): the same connection is tried again", async () => {
  const h = hub(pc({ online: true }), { record: pc({ online: true }), fresh: true });
  const attempt = tries(false, true);
  assert.equal(await comeBack(h, attempt, () => true), true);
  assert.equal(attempt.count, 2);
});

for (const [why, record, pushed] of [
  ["gone from the list", pc(), null],
  ["being removed", pc({ online: true, state: "removing" })],
  ["uninstalled at the PC", pc(), pc({ state: "uninstalled" })],
]) {
  test(`a PC ${why} is not waited for`, async () => {
    const attempt = tries(true);
    const h = hub(record, { record: pushed }, { record: later(4) });
    assert.equal(await comeBack(h, attempt, () => true), false);
    assert.equal(attempt.count, 0);
  });
}

test("the time to wait ran out", async () => {
  assert.equal(await comeBack(hub(pc()), tries(true), () => true), false);
});

test("closed here meanwhile: nothing more is tried", async () => {
  let wanted = true;
  const h = hub(pc({ online: true }), { record: later(5) });
  const attempt = async () => {
    wanted = false;
    throw new Error("closed");
  };
  assert.equal(await comeBack(h, attempt, () => wanted), false);
  assert.equal(h.asked, 0);
});

test("a try through a connection the PC has left is cancelled once its newer one is listed", async () => {
  const h = hub(pc({ online: true }), { record: later(7) });
  const signals = [];
  const attempt = async (signal) => {
    signals.push(signal);
    if (signals.length === 1) {
      const trying = hangs(signal);
      h.push(pc({ online: true })); // the same connection, listed again: no reason to stop
      assert.equal(signal.aborted, false);
      h.push(later(7)); // the PC connected anew while this try waited on its old connection
      return trying;
    }
  };
  assert.equal(await comeBack(h, attempt, () => true), true);
  assert.equal(signals.length, 2);
  assert.equal(signals[0].aborted, true);
  assert.equal(signals[1].aborted, false);
  assert.deepEqual(h.waits, [AGAIN_MS[0]]); // asked once; the list pushed meanwhile answers it at once
  assert.equal(h.watching.size, 0); // nothing watches once the tries are over
});

test("a PC that went offline during a try does not cancel it", async () => {
  const h = hub(pc({ online: true }));
  const attempt = async (signal) => {
    h.push(pc());
    h.push(null);
    assert.equal(signal.aborted, false);
  };
  assert.equal(await comeBack(h, attempt, () => true), true);
});
