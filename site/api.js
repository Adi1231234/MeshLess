// Requests to the hub, which serves this page.
export const hub = location.origin;

// The page is signed in by Cloudflare Access (Google), which also signs every request it makes.
// When that sign-in has run out, loading the page again leads through the sign-in.
export async function api(path) {
  const reply = await fetch(hub + path);
  if (reply.status === 401 || reply.redirected) {
    location.reload();
    throw new Error("מתחבר מחדש...");
  }
  return reply.json();
}
