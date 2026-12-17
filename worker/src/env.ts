import type { AccessEnv } from "./access";
import type { IceEnv } from "./ice";
import type { InstallerEnv } from "./installer/installer";

export interface Env extends IceEnv, AccessEnv, InstallerEnv {
  HUB: DurableObjectNamespace;
  ASSETS: Fetcher;
  CLIENT_TOKEN: string;
}

/** Who sent a signaling message, as the hub tags its socket: "device:<id>" or "client:<uuid>". */
export type Peer = { id: string };

/** A signaling message between a client and a device. The hub adds `from` and routes on `to`. */
export type Signal = { to: string; from?: string; type: string; session?: string; [key: string]: unknown };
