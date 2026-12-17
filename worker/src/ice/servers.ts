// ICE servers handed to every peer. STUN servers in several different networks on purpose:
// some ISPs send one socket out through different public addresses depending on the
// destination, so a peer must learn (and offer) every one of them.
import { withinFreeAllowance, type BudgetEnv } from "./budget";
import { turnServers, type IceServer, type TurnEnv } from "./turn";

const STUN = [
  "stun:stun.cloudflare.com:3478",
  "stun:stun.l.google.com:19302",
  "stun:stun.nextcloud.com:3478",
  "stun:global.stun.twilio.com:3478",
];

export interface IceEnv extends TurnEnv, BudgetEnv {}

// The relay (Cloudflare TURN) only when its key is set and this month's use is far from its free allowance.
export async function iceServers(env: IceEnv): Promise<IceServer[]> {
  const servers: IceServer[] = [{ urls: STUN }];
  if (env.TURN_KEY_ID && env.TURN_KEY_TOKEN && (await withinFreeAllowance(env))) servers.push(...(await turnServers(env)));
  return servers;
}
