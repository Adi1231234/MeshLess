// The keyboard belongs to the PC: noVNC reads keys only on its canvas, and a clicked button keeps
// the focus, so after Ctrl+Alt+Del the PIN typed at a locked PC, Esc, or Space (which pressed the
// button again) went to the button. So once any control of the screen view has acted, the focus
// goes back to the screen, unless the control moved it on itself (a dialog, the phone's typing
// field). `dialogs` are the screen's sheets that live outside the view (the Windows-key and monitors menus):
// closing one, by a choice or not, hands the focus back too.
import { $ } from "../lib/dom.js";

export function keepFocusOnScreen(focusScreen, dialogs) {
  // Bubbling, so it runs after the control's own click handler.
  $("viewer").addEventListener("click", ({ target }) => {
    const control = target.closest("button");
    const left = document.activeElement;
    if (control && (left === control || left === document.body)) focusScreen();
  });
  for (const dialog of dialogs) dialog.addEventListener("close", focusScreen);
}
