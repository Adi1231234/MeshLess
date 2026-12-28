// Cloudflare Realtime TURN credentials, the relay used only when no direct path exists.

export interface TurnEnv {
  TURN_KEY_ID?: string;
  TURN_KEY_TOKEN?: string;
}

export type IceServer = { urls: string[]; username?: string; credential?: string };

// Credentials end their relay a short while after they expire, so this lifetime is also the longest
// a relay keeps running after the hub stops handing out new ones (./budget.ts).
export const TTL_SECONDS = 4 * 3600;

// The relays handed out, in this order: over UDP, and over TLS on 443 for a network that blocks UDP.
// More of them only slow connecting down (docs/findings.md, "Fewer relay addresses").
const WANTED = [/^turn:[^?]+:3478\?transport=udp$/, /^turns:[^?]+:443\?transport=tcp$/];

// With either one missing every relay is kept: a slow connection is better than none.
function onlyWanted(relays: IceServer[]): IceServer[] {
  const single = relays.flatMap((relay) => relay.urls.map((url) => ({ ...relay, urls: [url] })));
  const found = WANTED.flatMap((wanted) => single.find(({ urls: [url] }) => wanted.test(url)) ?? []);
  return found.length === WANTED.length ? found : relays;
}

export async function turnServers(env: TurnEnv): Promise<IceServer[]> {
  const url = `https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`;
  // Unreachable or refusing, the TURN service is left out like an unset one: STUN still works.
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.TURN_KEY_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ttl: TTL_SECONDS }),
  }).catch(() => null);
  if (!response?.ok) return [];
  const body = (await response.json()) as { iceServers: IceServer[] };
  return onlyWanted(body.iceServers.filter((s) => s.username)); // its STUN entry duplicates ours
}
