// POST /api/installer: the one-file installer for a new PC (script.ts). It holds no secret: once
// installed, the PC asks to join and the site approves it (enroll/). The hub address PCs use and
// the operators' SSH keys come from the Worker's settings, the release it installs from the deploy.
import release from "../../release/latest.ps1";
import { reply } from "../reply";
import { adminKeys } from "./admin-keys";
import { installerScript } from "./script";

export interface InstallerEnv {
  DEVICE_HUB?: string; // the address PCs reach the hub at, e.g. https://meshless-hub.example.workers.dev
  ADMIN_KEY?: string; // the operators' SSH public keys every PC trusts, one per line
}

export function installer(env: InstallerEnv): Response {
  const keys = adminKeys(env.ADMIN_KEY);
  if (!env.DEVICE_HUB || keys.length === 0) {
    return reply.unavailable("set DEVICE_HUB and ADMIN_KEY on the hub first (wrangler secret put)");
  }
  return new Response(installerScript({ hub: env.DEVICE_HUB, adminKeys: keys, release }), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": 'attachment; filename="MeshLess-setup.ps1"',
      "Cache-Control": "no-store",
    },
  });
}
