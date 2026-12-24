// The web page's files (site/). index.html is asked for again on every visit and names every other
// file under this deploy's version, /v/<version>/<path>; the browser keeps those for a year without
// asking again. A page opened again then waits for one request (this page) before its code, styles,
// texts and fonts, instead of one per level of its imports, and a deploy, with a version of its
// own, is never mixed with the files of an older one. The page's own imports and its texts'
// addresses are relative, so they stay under the version index.html started them in.
export interface SiteEnv {
  ASSETS: Fetcher;
  VERSION: WorkerVersionMetadata;
}

const VERSIONED = /^\/v\/([^/]+)(\/.*)$/;
const KEPT = "public, max-age=31536000, immutable";

// A file of the page named in index.html: an address relative to it, not "https://...", "/api/..."
// or "#...".
const isPageFile = (address: string) => !/^([a-z][a-z\d+.-]*:|\/|#)/i.test(address);

function underVersion(page: Response, version: string): Response {
  const prefix = (attribute: string) => ({
    element(element: Element) {
      const address = element.getAttribute(attribute);
      if (address && isPageFile(address)) element.setAttribute(attribute, `/v/${version}/${address}`);
    },
  });
  // A copy: with no body to rewrite (HEAD, 304) the rewriter gives back its very input, and a fetched
  // response's headers cannot be changed.
  const html = new HTMLRewriter().on("link[href]", prefix("href")).on("script[src], img[src]", prefix("src"))
    .transform(new Response(page.body, page));
  // The file's own ETag stays the same across deploys whose index.html did not change, so a page
  // revalidated by it would keep naming an older version.
  html.headers.delete("ETag");
  return html;
}

function kept(file: Response): Response {
  const copy = new Response(file.body, file);
  copy.headers.set("Cache-Control", KEPT);
  return copy;
}

export async function siteFile(request: Request, env: SiteEnv): Promise<Response> {
  const url = new URL(request.url);
  const versioned = VERSIONED.exec(url.pathname);
  if (!versioned) {
    const file = await env.ASSETS.fetch(request);
    const isPage = file.headers.get("Content-Type")?.startsWith("text/html");
    return isPage ? underVersion(file, env.VERSION.id) : file;
  }
  url.pathname = versioned[2];
  const file = await env.ASSETS.fetch(new Request(url, request));
  // Another version is a page opened before this deploy: it gets this deploy's file, not to keep.
  // A 304 says "keep" too: its headers replace those the browser stored with the file (RFC 9111).
  const found = file.ok || file.status === 304;
  return versioned[1] === env.VERSION.id && found ? kept(file) : file;
}
