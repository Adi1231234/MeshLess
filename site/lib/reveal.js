// The page stays unseen (`data-loading` on <html>, style.css) until its texts are written in its
// own font, so it first shows whole: never with empty labels, in the other direction or in a
// fallback font that then swaps. Its colours show from the first paint (theme/boot.js).
export async function revealPage() {
  document.body.getBoundingClientRect(); // lays the texts out, which starts loading their fonts
  await document.fonts.ready;
  delete document.documentElement.dataset.loading;
}
