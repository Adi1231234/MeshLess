// The install scripts are bundled as text (wrangler.jsonc, "rules").
declare module "*.ps1" {
  const text: string;
  export default text;
}
