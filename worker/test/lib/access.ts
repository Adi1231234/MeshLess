// A stand-in for Cloudflare Access: its signing key, served where the hub fetches Access's keys,
// and a signed-in person's token.
import { env } from "cloudflare:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { vi } from "vitest";
import worker from "../../src/index";

export const ACCESS = { SITE_HOST: "site.example.com", ACCESS_TEAM: "https://team.example.com", ACCESS_AUD: "test-aud" };
export const SITE = `https://${ACCESS.SITE_HOST}`;

/** A request from the site's own page, by the person `token` signs in. */
export const fromSite = (token: string, path: string, init: RequestInit = {}) =>
  worker.fetch(new Request(`${SITE}${path}`, {
    ...init, headers: { "Cf-Access-Jwt-Assertion": token, Origin: SITE, ...(init.headers as Record<string, string>) },
  }), { ...env, ...ACCESS });

/** Serves a new key as Access's, and gives a token signed with it. */
export async function signedIn(): Promise<string> {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "test", alg: "RS256", use: "sig" };
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) =>
    String(input instanceof Request ? input.url : input) === `${ACCESS.ACCESS_TEAM}/cdn-cgi/access/certs`
      ? Promise.resolve(Response.json({ keys: [jwk] }))
      : realFetch(input, init));
  return new SignJWT({ email: "person@example.com" }).setProtectedHeader({ alg: "RS256", kid: "test" })
    .setIssuer(ACCESS.ACCESS_TEAM).setAudience(ACCESS.ACCESS_AUD).setIssuedAt().setExpirationTime("1h")
    .sign(privateKey);
}
