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
