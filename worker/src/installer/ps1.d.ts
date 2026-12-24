// The install scripts, and the release a deploy finds (worker/release), are bundled as text (wrangler.jsonc, "rules").
declare module "*.ps1" {
  const text: string;
  export default text;
}
