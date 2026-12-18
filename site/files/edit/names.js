// Whether a name typed for a new folder or a rename can be one on Windows, and whether the folder
// already holds it (Windows does not tell names apart by case). Asked here first, so the answer is
// in the page's words rather than the PC's.

const FORBIDDEN = /[\\/:*?"<>|\u0000-\u001f]/;

export const sameName = (a, b) => a.localeCompare(b, undefined, { sensitivity: "accent" }) === 0;

/** The page text that says why `name` cannot be a new name in a folder of `entries`, or null;
 *  `own` is the entry being renamed, which may keep its name in another case. */
export function nameProblem(name, entries, own = null) {
  if (FORBIDDEN.test(name) || name === "." || name === ".." || /[. ]$/.test(name)) return "files.error.badName";
  if (entries.some((entry) => entry !== own && sameName(entry.name, name))) return "files.error.exists";
  return null;
}

/** The entries of `entries` whose names are among `names`. */
export const takenBy = (names, entries) => entries.filter((entry) => names.some((name) => sameName(entry.name, name)));

/** `name`, or the first of "name (2)", "name (3)"... that `entries` do not hold, as Windows
 *  names a new folder; a file's number goes before its extension ("report (2).pdf"). */
export function freeName(name, entries, dir = true) {
  const taken = (candidate) => entries.some((entry) => sameName(entry.name, candidate));
  const [, end] = stemOf({ name, dir });
  let count = 1;
  let candidate = name;
  while (taken(candidate)) candidate = `${name.slice(0, end)} (${++count})${name.slice(end)}`;
  return candidate;
}

/** The part of an entry's name a rename selects first: a file's name without its extension, so
 *  typing keeps the extension ("report.pdf" gives [0, 6]); a folder's whole name. */
export function stemOf({ name, dir }) {
  const dot = name.lastIndexOf(".");
  return [0, !dir && dot > 0 ? dot : name.length];
}
