// Sign-in on the site's own address, by Cloudflare Access (Google): Access stands in front of
// that address and adds a signed token to every request it lets through. Checking that token
// here means a request that reached the Worker some other way is not taken as signed in.
import { createRemoteJWKSet, jwtVerify } from "jose";

export interface AccessEnv {
  SITE_HOST?: string; // the site's address, e.g. hub.example.com; unset: no site
  ACCESS_TEAM?: string; // https://<team>.cloudflareaccess.com
  ACCESS_AUD?: string; // the Access application's audience tag
}

let keys: ReturnType<typeof createRemoteJWKSet> | undefined;

export function isSite(url: URL, env: AccessEnv): boolean {
  return env.SITE_HOST !== undefined && url.hostname === env.SITE_HOST;
}

export async function isSignedIn(request: Request, env: AccessEnv): Promise<boolean> {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !env.ACCESS_TEAM || !env.ACCESS_AUD) return false;
  keys ??= createRemoteJWKSet(new URL(`${env.ACCESS_TEAM}/cdn-cgi/access/certs`));
  try {
    await jwtVerify(token, keys, { issuer: env.ACCESS_TEAM, audience: env.ACCESS_AUD });
    return true;
  } catch {
    return false;
  }
}
