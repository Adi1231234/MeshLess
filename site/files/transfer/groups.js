// What was picked or dropped, as one upload for each name it puts in the folder (a file, or a
// folder with everything in it), so each has its own row, progress and Cancel in the panel.

const topOf = (path) => path.split("/")[0];

/** `found` ({items: [{file, path}], folders}) split by the name each path starts with:
 *  [{name, found, total}], `total` the bytes of the group's files, in the order picked. */
export function groupsOf({ items, folders = [] }) {
  const groups = new Map();
  const group = (path) => {
    const name = topOf(path);
    if (!groups.has(name)) groups.set(name, { name, found: { items: [], folders: [] }, total: 0 });
    return groups.get(name);
  };
  for (const item of items) {
    const into = group(item.path);
    into.found.items.push(item);
    into.total += item.file.size;
  }
  for (const path of folders) group(path).found.folders.push(path);
  return [...groups.values()];
}

/** How many files of one group go at once while `groups` go together: the line's share of the
 *  `limit` (send-all.js), at least one each. */
export const shareOf = (limit, groups) => Math.max(1, Math.ceil(limit / Math.max(1, groups)));
