// Requests to the hub, which serves this page.
import { TextError } from "./i18n/text.js";

export const hub = location.origin;

// The page is signed in by Cloudflare Access (Google), which also signs every request it makes.
// When that sign-in has run out, loading the page again leads through the sign-in.
// A refusal becomes an error with the hub's `status`, for the page to explain.
async function request(path, init) {
  const reply = await fetch(hub + path, init);
  if (reply.status === 401 || reply.redirected) {
    location.reload();
    throw new TextError("error.reconnecting");
  }
  if (!reply.ok) throw Object.assign(new Error((await reply.text()) || reply.statusText), { status: reply.status });
  return reply;
}

export const api = async (path) => (await request(path)).json();

/** A change for the hub (POST, PATCH, DELETE), with an optional JSON body; resolves with its reply. */
export const send = (path, method, body) =>
  request(path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
