// The language of the Google account the page is signed in with, as an i18next detector.
// Cloudflare Access puts the account's OIDC `locale` claim in the identity once its Google
// login method is set to pass that claim (see site/README.md); until then this finds nothing.
async function accountLocale() {
  try {
    const reply = await fetch("/cdn-cgi/access/get-identity");
    const locale = reply.ok && (await reply.json()).oidc_fields?.locale;
    return locale ? Intl.getCanonicalLocales(locale)[0] : undefined; // an old "iw" becomes "he"
  } catch {
    return undefined; // not signed in, or a copy served without Access: the browser decides
  }
}

export async function googleAccountDetector() {
  const locale = await accountLocale();
  return { name: "googleAccount", lookup: () => locale };
}
