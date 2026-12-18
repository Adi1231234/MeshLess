// What a PC asking to join says of itself (GET /ws/enroll?computer=&user=&windows=&v=), and the IP
// the hub saw it come from. The site shows it all to the person deciding, so each field is short
// and holds no control character.
import { versionOf } from "../request";
import type { Details } from "./requests";

const FIELDS = { computer: [1, 64], user: [0, 128], windows: [0, 128] } as const;

/** The details, or why they are refused. */
export function readDetails(request: Request, url: URL): Details | string {
  const value: Record<string, string> = {};
  for (const [name, [min, max]] of Object.entries(FIELDS)) {
    const text = (url.searchParams.get(name) ?? "").trim();
    if (text.length < min || text.length > max || /\p{Cc}/u.test(text)) {
      return `${name}: ${min}-${max} characters, no control characters`;
    }
    value[name] = text;
  }
  const ip = request.headers.get("CF-Connecting-IP") ?? "";
  return { computer: value.computer, user: value.user, windows: value.windows, version: versionOf(url), ip };
}
