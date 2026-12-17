import type { AccessEnv } from "./access";
import type { IceEnv } from "./ice/servers";
import type { InstallerEnv } from "./installer/installer";
import type { SiteEnv } from "./site/files";

export interface Env extends IceEnv, AccessEnv, InstallerEnv, SiteEnv {
  HUB: DurableObjectNamespace;
  CLIENT_TOKEN: string;
}
