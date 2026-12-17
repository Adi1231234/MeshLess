// What typing did to a text: how many characters it deleted from the end of `before`, and which
// it added after them. A correction (autocorrect, a chosen suggestion) rewrites the text from
// its first difference, so that part counts as deleted and typed again. Characters, not UTF-16
// units, so an emoji is one BackSpace.
export function textChange(before, after) {
  const was = Array.from(before);
  const now = Array.from(after);
  let same = 0;
  while (same < was.length && same < now.length && was[same] === now[same]) same++;
  return { deleted: was.length - same, added: now.slice(same) };
}
