// How many PCs may wait to join (enroll/requests.ts): 5 of one network, 20 in all, shared evenly
// between the networks once they are taken, so a few networks cannot keep a real PC out.
import { afterEach, beforeAll, expect, it } from "vitest";
import { signedIn } from "./lib/access";
import { closeSockets } from "./lib/hub";
import { askToJoin, closedWith, makeKey } from "./lib/keys";
import { asking, enrollEvents, rejectAll, waitingList } from "./lib/requests";

const REAL = "203.0.113.9";
let person = "";
beforeAll(async () => { person = await signedIn(); });
afterEach(async () => { closeSockets(); await rejectAll(person); });

const ask = async (ip: string, k?: Awaited<ReturnType<typeof makeKey>>) =>
  (await askToJoin(k ?? (await makeKey()), "FAKE", ip)).status;
const waitingFrom = async (ip: string) => (await waitingList(person)).filter((r) => r.ip === ip).length;

/** Takes all 20 places, the addresses of `networks` asking in turn; the PCs in the order they asked. */
async function fill(networks: number) {
  const all = [];
  for (let n = 0; n < 20; n++) all.push(await asking(await makeKey(), `FAKE-${n}`, `198.51.100.${n % networks}`));
  return all;
}

it("takes 5 waiting from one IPv4 address, and from one customer's IPv6 network", async () => {
  for (let n = 1; n <= 5; n++) {
    expect(await ask("198.51.100.7")).toBe(101);
    expect(await ask(`2001:db8:1:${n}::${n}`)).toBe(101);
  }
  expect(await ask("198.51.100.7")).toBe(429);
  expect(await ask("2001:db8:1::6")).toBe(429);
  expect(await ask("198.51.100.8")).toBe(101);
  expect(await ask("2001:db8:2::1")).toBe(101);
});

it("counts a request where it was first made, wherever its PC asks from later", async () => {
  for (let n = 0; n < 5; n++) {
    const k = await makeKey();
    expect(await ask("198.51.100.1", k)).toBe(101);
    expect(await ask("198.51.100.2", k)).toBe(101);
  }
  expect(await ask("198.51.100.1")).toBe(429);
});

it("lets a PC of another network in when 4 networks took all the places", async () => {
  const newest = (await fill(4))[16]; // of the first network: all have 5
  const closed = closedWith(newest.ws);
  expect(await ask(REAL)).toBe(101);
  expect(await closed).toMatchObject({ code: 4000 });
  expect(await enrollEvents("enroll.displaced", newest.got[0].request ?? "")).toMatchObject([{ actor: "hub", name: "FAKE-16" }]);
  expect(await waitingList(person)).toHaveLength(20);
});

it("shares the places evenly, and no further", async () => {
  await fill(4);
  for (let n = 0; n < 4; n++) expect(await ask(REAL)).toBe(101);
  expect(await ask(REAL)).toBe(429); // 5 networks have 4 each
  for (let n = 0; n < 4; n++) expect(await ask(`198.51.100.${n}`)).toBe(429);
  expect(await waitingFrom(REAL)).toBe(4);
});

it("refuses a new network only when 20 others have one waiting each", async () => {
  await fill(20);
  expect(await ask(REAL)).toBe(429);
});
