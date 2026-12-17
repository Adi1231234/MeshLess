// The tests' `env` (cloudflare:test) is the hub's own.
import type { Env as HubEnv } from "../src/env";

declare global {
  namespace Cloudflare {
    interface Env extends HubEnv {}
  }
}
