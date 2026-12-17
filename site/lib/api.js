// Requests to the hub, which serves this page.
import { TextError } from "../i18n/text.js";

// A request that never got an answer (no network) says so in the page's language, not the
// browser's "Failed to fetch"; a cancelled one stays an AbortError, which callers ignore.
async function reach(path, init) {
  try {
    return await fetch(path, init);
  } catch (error) {
    throw error.name === "AbortError" ? error : new TextError("error.network");
  }
}

// A refusal of the hub's own is plain text (worker/src/reply.ts). Anything else is a page from
// Cloudflare in front of it (a Worker that failed, a timeout), told by its status alone.
async function refusal(reply) {
  const own = reply.headers.get("Content-Type")?.startsWith("text/plain") && (await reply.text());
  const error = own ? new Error(own) : new TextError("error.status", { status: reply.status });
  return Object.assign(error, { status: reply.status });
}

// The page is signed in by Cloudflare Access (Google), which also signs every request it makes.
// When that sign-in has run out, loading the page again leads through the sign-in.
// A refusal becomes an error with the hub's `status`, for the page to explain.
export async function request(path, init) {
  const reply = await reach(path, init);
  if (reply.status === 401 || reply.redirected) {
    location.reload();
    throw new TextError("error.reconnecting");
  }
  if (!reply.ok) throw await refusal(reply);
  return reply;
}

export const api = async (path, init) => (await request(path, init)).json();

/** A change for the hub (POST, PATCH, DELETE), with an optional JSON body; resolves with its reply. */
export const send = (path, method, body) =>
  request(path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
