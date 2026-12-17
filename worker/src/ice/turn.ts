// Cloudflare Realtime TURN credentials, the relay used only when no direct path exists.

export interface TurnEnv {
  TURN_KEY_ID?: string;
  TURN_KEY_TOKEN?: string;
}

export type IceServer = { urls: string[]; username?: string; credential?: string };

// Credentials end their relay a short while after they expire, so this lifetime is also the longest
// a relay keeps running after the hub stops handing out new ones (./budget.ts).
export const TTL_SECONDS = 4 * 3600;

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
  return body.iceServers.filter((s) => s.username); // its STUN entry duplicates ours
}
