// The order of a folder's entries: folders first, then by the column picked, either way; entries
// alike in it keep the name's order. Names compare as people read them ("file 2" before "file 10")
// and without case, as Explorer shows them.

const BY = {
  name: () => 0, // the name is the tie-break below
  size: (a, b) => (a.size ?? 0) - (b.size ?? 0),
  date: (a, b) => (a.mtime ?? 0) - (b.mtime ?? 0),
};

/** `entries` ({name, size, mtime, dir}) sorted by `by` ("name", "size" or "date"). */
export function sorted(entries, { by, descending }, language) {
  const names = new Intl.Collator(language, { numeric: true, sensitivity: "base" });
  const way = descending ? -1 : 1;
  return [...entries].sort((a, b) =>
    Number(Boolean(b.dir)) - Number(Boolean(a.dir)) || way * (BY[by](a, b) || names.compare(a.name, b.name)));
}
