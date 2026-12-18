// POST /api/installer: the one-file installer for a new PC (script.ts). The Worker variable
// INSTALLER picks which: "code" (the default) adds the PC under a free id from {"name"} and the
// file carries a one-time code for its token (claim/claim.ts); "approval" adds nothing and the file
// holds no secret, the PC asks to join once installed (enroll/). The hub address PCs use and the
// operators' SSH keys come from the Worker's settings.
import { ACTOR_HEADER, actorOf } from "../actor";
import { reply } from "../reply";
import { readBody } from "../request";
import { adminKeys } from "./admin-keys";
import { installerScript, type Values } from "./script";

export interface InstallerEnv {
  DEVICE_HUB?: string; // the address PCs reach the hub at, e.g. https://meshless-hub.example.workers.dev
  ADMIN_KEY?: string; // the operators' SSH public keys every PC trusts, one per line
  INSTALLER?: string; // "code" or "approval"
}

export const installerMode = (env: InstallerEnv) => (env.INSTALLER === "approval" ? "approval" : "code");

export async function installer(request: Request, env: InstallerEnv, hub: DurableObjectStub): Promise<Response> {
  const keys = adminKeys(env.ADMIN_KEY);
  if (!env.DEVICE_HUB || keys.length === 0) {
    return reply.unavailable("set DEVICE_HUB and ADMIN_KEY on the hub first (wrangler secret put)");
  }
  const values: Values = { hub: env.DEVICE_HUB, adminKeys: keys };
  if (installerMode(env) === "code") {
    const { name } = await readBody(request);
    const enrolled = await hub.fetch("https://hub/api/installer", {
      method: "POST", headers: { [ACTOR_HEADER]: actorOf(request) ?? "" }, body: JSON.stringify({ name }),
    });
    if (!enrolled.ok) return enrolled;
    ({ id: values.id, code: values.code } = await enrolled.json<{ id: string; code: string }>());
  }
  return new Response(installerScript(values), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="MeshLess-${values.id ?? "setup"}.ps1"`,
      "Cache-Control": "no-store",
    },
  });
}
