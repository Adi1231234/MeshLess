// The hub as the browser tests run it (wrangler dev, playwright.config.ts): worker/src itself, with a
// stand-in for Cloudflare Access before it. Access lets a signed-in person's request through with
// a signed token on it; here every request to the site's address gets one, and the key that proves
// it is served where the hub looks for Access's keys (worker/src/access.ts).
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import type { Env } from "../worker/src/env";
import worker from "../worker/src/index";

export { Hub } from "../worker/src/index";

type AccessKeys = Awaited<ReturnType<typeof generateKeyPair>>;
let keys: Promise<AccessKeys> | undefined; // made in a request: Workers have no random numbers before one

async function signedIn(env: Env, { privateKey }: AccessKeys): Promise<string> {
  return new SignJWT({ email: "person@example.com" }).setProtectedHeader({ alg: "RS256", kid: "test" })
    .setIssuer(env.ACCESS_TEAM!).setAudience(env.ACCESS_AUD!).setIssuedAt().setExpirationTime("1h")
    .sign(privateKey);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const made = await (keys ??= generateKeyPair("RS256"));
    if (url.pathname === "/cdn-cgi/access/certs") {
      return Response.json({ keys: [{ ...(await exportJWK(made.publicKey)), kid: "test", alg: "RS256", use: "sig" }] });
    }
    if (url.hostname !== env.SITE_HOST) return worker.fetch(request, env);
    const headers = new Headers(request.headers);
    headers.set("Cf-Access-Jwt-Assertion", await signedIn(env, made));
    return worker.fetch(new Request(request, { headers }), env);
  },
};
