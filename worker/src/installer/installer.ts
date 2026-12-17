// POST /api/installer {"name"}: adds a PC under a free id and answers with its one-file installer
// (script.ts), which carries a one-time code for the PC's token (claim/claim.ts). The hub address
// PCs use and the operator's SSH key come from the Worker's settings.
import { ACTOR_HEADER, actorOf } from "../actor";
import { reply } from "../reply";
import { readBody } from "../request";
import { installerScript } from "./script";

export interface InstallerEnv {
  DEVICE_HUB?: string; // the address PCs reach the hub at, e.g. https://meshless-hub.example.workers.dev
  ADMIN_KEY?: string; // the operator's SSH public key, the one every PC trusts
}

export async function installer(request: Request, env: InstallerEnv, hub: DurableObjectStub): Promise<Response> {
  if (!env.DEVICE_HUB || !env.ADMIN_KEY) {
    return reply.unavailable("set DEVICE_HUB and ADMIN_KEY on the hub first (wrangler secret put)");
  }
  const { name } = await readBody(request);
  const enrolled = await hub.fetch("https://hub/api/installer", {
    method: "POST", headers: { [ACTOR_HEADER]: actorOf(request) ?? "" }, body: JSON.stringify({ name }),
  });
  if (!enrolled.ok) return enrolled;
  const { id, code } = await enrolled.json<{ id: string; code: string }>();
  const script = installerScript({ hub: env.DEVICE_HUB, id, code, adminKey: env.ADMIN_KEY });
  return new Response(script, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="MeshLess-${id}.ps1"`,
      "Cache-Control": "no-store",
    },
  });
}
