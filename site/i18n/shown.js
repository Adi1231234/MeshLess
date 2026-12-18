// A value shown in an element: a page text {key, values}, or someone's own words (a line, or a
// list of them), each line isolated so an address or a name keeps its order in a right-to-left
// page. Used for lines of details (details/, join/).
import { setText } from "./text.js";

export function showValue(element, shown) {
  if (shown.key) return setText(element, shown.key, shown.values), element;
  const lines = [shown].flat().map((line) => Object.assign(document.createElement("bdi"), { textContent: line }));
  element.replaceChildren(...lines.flatMap((line, i) => (i ? [document.createElement("br"), line] : [line])));
  return element;
}

/** A <dt> and a <dd> for a line [label, value]. */
export const detailRow = ([label, value]) =>
  [showValue(document.createElement("dt"), label), showValue(document.createElement("dd"), value)];
