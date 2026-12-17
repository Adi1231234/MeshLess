// ICE servers handed to every peer. STUN servers in several different networks on purpose:
// some ISPs send one socket out through different public addresses depending on the
// destination, so a peer must learn (and offer) every one of them.

const STUN = [
  "stun:stun.cloudflare.com:3478",
  "stun:stun.l.google.com:19302",
  "stun:stun.nextcloud.com:3478",
  "stun:global.stun.twilio.com:3478",
];

export interface IceEnv {
  TURN_KEY_ID?: string;
  TURN_KEY_TOKEN?: string;
}

type IceServer = { urls: string[]; username?: string; credential?: string };

export async function iceServers(env: IceEnv): Promise<IceServer[]> {
  const servers: IceServer[] = [{ urls: STUN }];
  if (env.TURN_KEY_ID && env.TURN_KEY_TOKEN) servers.push(...(await turn(env.TURN_KEY_ID, env.TURN_KEY_TOKEN)));
  return servers;
}

// Cloudflare Realtime TURN: short-lived credentials, the relay used only when no direct path exists.
async function turn(keyId: string, token: string): Promise<IceServer[]> {
  const url = `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`;
  // Unreachable or refusing, the TURN service is left out like an unset one: STUN still works.
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ttl: 86400 }),
  }).catch(() => null);
  if (!response?.ok) return [];
  const body = (await response.json()) as { iceServers: IceServer[] };
  return body.iceServers.filter((s) => s.username); // its STUN entry duplicates ours
}
