/** Resolves with a PC's drives, [{path ("C:"), total, free}], by their letter: `info`'s, asked
 *  over its `control` channel (docs/protocol.md). */
export async function drives(control) {
  const { disks } = await control.call("info");
  return disks.toSorted((a, b) => a.path.localeCompare(b.path));
}
