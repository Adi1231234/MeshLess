// A device's name is what people see and may change; its id is what programs use and never changes.

export const MAX_NAME = 64;
const ID = /^[a-z0-9-]{1,63}$/;

export const isId = (id: string) => ID.test(id);

/** A name as typed, trimmed; null when it is empty, too long, or holds control characters. */
export function cleanName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const trimmed = name.trim();
  return trimmed && trimmed.length <= MAX_NAME && !/\p{Cc}/u.test(trimmed) ? trimmed : null;
}

/** An id made from a name's Latin letters and digits, starting "pc" when it has no Latin letter
 *  ("קופה 2" is pc-2), with -2, -3, ... added while that id is taken. */
export function freeId(name: string, taken: (id: string) => boolean): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "");
  const base = /[a-z]/.test(slug) ? slug : ["pc", slug].filter(Boolean).join("-");
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (!taken(id)) return id;
  }
}
