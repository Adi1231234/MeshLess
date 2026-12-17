// The page's elements, which of its two views (the PC list or one screen) is on show, and the
// state of a two-state button (aria-pressed).
export const $ = (id) => document.getElementById(id);

export function showView(name) {
  document.body.dataset.view = name;
}

export const isPressed = (button) => button.getAttribute("aria-pressed") === "true";

export const setPressed = (button, on) => button.setAttribute("aria-pressed", String(on));
