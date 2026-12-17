// The appearance switcher: the palette button in the list's header opens a dialog where a choice
// redraws the whole page at once (boot.js draws and keeps it), so the page behind the dialog is
// the larger preview. The choice on show is read back from <html>, where boot.js marks it.
import { $ } from "../dom.js";
import { renderTexts } from "../i18n/text.js";
import { appearanceDialog } from "./dialog.js";
import { followInBrowserBar } from "./browserBar.js";

const root = document.documentElement;

function markChosen(dialog) {
  for (const button of dialog.querySelectorAll(".choice")) {
    const { mode, palette } = button.dataset;
    const on = mode ? mode === root.dataset.mode : palette === root.dataset.theme;
    button.setAttribute("aria-pressed", String(on));
  }
}

function choose(dialog, button) {
  if (button.getAttribute("aria-pressed") === "true") return;
  const { mode, palette } = button.dataset;
  document.dispatchEvent(new CustomEvent("appearance", { detail: mode ? { mode } : { palette } }));
  markChosen(dialog);
}

export function setupSwitcher() {
  const dialog = appearanceDialog();
  document.body.append(dialog);
  renderTexts(dialog);
  dialog.addEventListener("click", (event) => {
    // The sheet fills the dialog, so a click on the dialog itself is on its backdrop.
    if (event.target === dialog || event.target.closest(".close")) return dialog.close();
    const button = event.target.closest(".choice");
    if (button) choose(dialog, button);
  });
  $("appearance").onclick = () => {
    markChosen(dialog);
    dialog.showModal();
  };
  followInBrowserBar();
}
