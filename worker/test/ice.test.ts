// TURN is an extra: peers always get STUN, and the relay only while its use is well inside the free allowance.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { STOP_AT_BYTES } from "../src/ice/budget";
import { iceServers } from "../src/ice/servers";

const withTurn = { TURN_KEY_ID: "key", TURN_KEY_TOKEN: "token", TURN_ACCOUNT_ID: "account", TURN_USAGE_TOKEN: "analytics" };
const UDP = "turn:turn.cloudflare.com:3478?transport=udp";
const TLS = "turns:turn.cloudflare.com:443?transport=tcp";
// The other relays Cloudflare names.
const OTHERS = ["turn:turn.cloudflare.com:3478?transport=tcp", "turns:turn.cloudflare.com:5349?transport=tcp",
  "turn:turn.cloudflare.com:443?transport=udp", "turn:turn.cloudflare.com:80?transport=tcp"];
const answer = (relays: string[]) => Response.json({ iceServers: [
  { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:53"] },
  { urls: relays, username: "u", credential: "c" },
] });
const credentials = answer([UDP, ...OTHERS, TLS]);
const usage = (egressBytes: number) => Response.json({ data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups: [{ sum: { egressBytes } }] }] } }, errors: null });

// Each test starts past the previous one's cached usage reading.
let clock = Date.UTC(2026, 11, 1);
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime((clock += 3_600_000)); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

function serve(graphql: () => Response | Promise<Response>, turn: () => Response | Promise<Response> = () => credentials.clone()) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
    String(input).includes("/graphql") ? graphql() : turn());
}
const urls = async (env: object) => (await iceServers(env)).map((s) => s.urls[0]);

it("adds TURN's servers with credentials, not its STUN entry, while use is under the limit", async () => {
  const fetch = serve(() => usage(STOP_AT_BYTES - 1));
  expect(await urls(withTurn)).toEqual(["stun:stun.cloudflare.com:3478", UDP, TLS]);
  const sent = JSON.parse(String(fetch.mock.calls[0][1]?.body));
  expect(sent.variables).toEqual({ account: "account", since: "2026-11-01" });
});

it("hands out only the UDP and the TLS 443 relay, in that order wherever they stand, with their credentials", async () => {
  serve(() => usage(0), () => answer([TLS, ...OTHERS, UDP]));
  expect((await iceServers(withTurn)).slice(1)).toEqual([
    { urls: [UDP], username: "u", credential: "c" },
    { urls: [TLS], username: "u", credential: "c" },
  ]);
});

it.each([["UDP", [...OTHERS, TLS]], ["TLS 443", [UDP, ...OTHERS]], ["either", OTHERS]])(
  "keeps every relay when Cloudflare does not name the %s one", async (_, relays) => {
    serve(() => usage(0), () => answer(relays));
    expect((await iceServers(withTurn)).slice(1)).toEqual([{ urls: relays, username: "u", credential: "c" }]);
  });

it("stops handing out TURN once use reaches the limit", async () => {
  const fetch = serve(() => usage(STOP_AT_BYTES));
  expect(await urls(withTurn)).toEqual(["stun:stun.cloudflare.com:3478"]);
  expect(fetch).toHaveBeenCalledTimes(1); // no credentials were asked for
});

it("gives no TURN when its use cannot be read", async () => {
  serve(() => Response.json({ data: null, errors: [{ message: "quota" }] }));
  expect(await urls(withTurn)).toEqual(["stun:stun.cloudflare.com:3478"]);
  vi.setSystemTime((clock += 3_600_000));
  serve(() => Promise.reject(new TypeError("Network connection lost.")));
  expect(await urls(withTurn)).toEqual(["stun:stun.cloudflare.com:3478"]);
  vi.setSystemTime((clock += 3_600_000));
  expect(await urls({ TURN_KEY_ID: "key", TURN_KEY_TOKEN: "token" })).toEqual(["stun:stun.cloudflare.com:3478"]);
});

it("reads the use at most once a minute", async () => {
  const fetch = serve(() => usage(0));
  await iceServers(withTurn);
  await iceServers(withTurn);
  expect(fetch.mock.calls.filter(([input]) => String(input).includes("/graphql"))).toHaveLength(1);
});

it("gives the STUN servers when the TURN service cannot be reached", async () => {
  serve(() => usage(0), () => Promise.reject(new TypeError("Network connection lost.")));
  expect(await urls(withTurn)).toEqual(["stun:stun.cloudflare.com:3478"]);
});

it("asks nothing of Cloudflare when TURN is not set up", async () => {
  const fetch = serve(() => usage(0));
  expect(await urls({})).toEqual(["stun:stun.cloudflare.com:3478"]);
  expect(fetch).not.toHaveBeenCalled();
});
