import type { AccessEnv } from "./access";
import type { IceEnv } from "./ice";
import type { InstallerEnv } from "./installer/installer";

export interface Env extends IceEnv, AccessEnv, InstallerEnv {
  HUB: DurableObjectNamespace;
  ASSETS: Fetcher;
  CLIENT_TOKEN: string;
}
