// POST /api/installer {"name"}: adds a PC under a free id and answers with its one-file installer
// (script.ts), which carries a one-time code for the PC's token (claim/claim.ts). The hub address
// PCs use and the operators' SSH keys come from the Worker's settings.
import { ACTOR_HEADER, actorOf } from "../actor";
import { reply } from "../reply";
import { readBody } from "../request";
import { adminKeys } from "./admin-keys";
import { installerScript } from "./script";

export interface InstallerEnv {
  DEVICE_HUB?: string; // the address PCs reach the hub at, e.g. https://meshless-hub.example.workers.dev
  ADMIN_KEY?: string; // the operators' SSH public keys every PC trusts, one per line
}

export async function installer(request: Request, env: InstallerEnv, hub: DurableObjectStub): Promise<Response> {
  const keys = adminKeys(env.ADMIN_KEY);
  if (!env.DEVICE_HUB || keys.length === 0) {
    return reply.unavailable("set DEVICE_HUB and ADMIN_KEY on the hub first (wrangler secret put)");
  }
  const { name } = await readBody(request);
  const enrolled = await hub.fetch("https://hub/api/installer", {
    method: "POST", headers: { [ACTOR_HEADER]: actorOf(request) ?? "" }, body: JSON.stringify({ name }),
  });
  if (!enrolled.ok) return enrolled;
  const { id, code } = await enrolled.json<{ id: string; code: string }>();
  const script = installerScript({ hub: env.DEVICE_HUB, id, code, adminKeys: keys });
  return new Response(script, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="MeshLess-${id}.ps1"`,
      "Cache-Control": "no-store",
    },
  });
}
