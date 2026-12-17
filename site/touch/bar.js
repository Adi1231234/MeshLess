// The bar above a live screen folds away on a phone, so the whole height shows the PC; a small
// handle at the top brings it back. While the screen is not live the bar always shows (CSS),
// so the way back to the list is never hidden.
import { $ } from "../lib/dom.js";

export function setupBar() {
  const fold = (folded) => ($("viewer").dataset.bar = folded ? "folded" : "");
  $("fold-bar").onclick = () => fold(true);
  $("unfold-bar").onclick = () => fold(false);
}
