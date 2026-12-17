// A folder on the PC as SFTP names it (docs/protocol.md): "/C:/" for a drive's root, with the
// slash (pkg/sftp makes "/C:" into "C:", the service's current folder on that drive), and
// "/C:/Users/pc-1" below it.

/** The root folder of `drive` ("C:"). */
export const driveRoot = (drive) => `/${drive}/`;

/** The path of `name` inside `folder`. */
export const child = (folder, name) => (folder.endsWith("/") ? folder + name : `${folder}/${name}`);

/** The folder's way down from its drive's root: [{name, path}], the drive first. */
export function crumbs(folder) {
  const [drive, ...names] = folder.split("/").filter(Boolean);
  const way = [{ name: drive, path: driveRoot(drive) }];
  for (const name of names) way.push({ name, path: child(way.at(-1).path, name) });
  return way;
}

/** The drive ("C:") a path is on. */
export const driveOf = (path) => crumbs(path)[0].name;

/** The relative path's folders, each after the folders it is in: "a/b/c.txt" gives "a", "a/b". */
export const foldersOf = (relative) =>
  relative.split("/").slice(0, -1).map((_, i, names) => names.slice(0, i + 1).join("/"));
