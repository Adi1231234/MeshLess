// One button of a sheet that lists what can be done to something (a PC, a file): it closes the
// sheet, then does it.
import { setText } from "../i18n/text.js";

/** A button labelled `label` (a page text) that closes `sheet` and calls `act()`; `kind` is a
 *  button style ("danger"). */
export function sheetAction(sheet, label, act, kind = "") {
  const button = Object.assign(document.createElement("button"), { type: "button", className: `btn ${kind}` });
  setText(button, label);
  button.onclick = () => {
    sheet.close();
    act();
  };
  return button;
}
