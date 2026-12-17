// Draws the page in the chosen palette and mode: the palette as `data-theme` on <html>, which
// its file in palettes/ reads, and dark as the `dark` class. A classic script in <head>, so the
// first paint is already in the choice. It is the one keeper of the choice (this browser's
// storage): the switcher only sends a change as an "appearance" event.
(() => {
  const KEY = "meshless.appearance";
  const MODES = ["light", "dark", "system"];
  const root = document.documentElement;
  const systemDark = matchMedia("(prefers-color-scheme: dark)");

  function stored() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || {};
    } catch {
      return {}; // unreadable or blocked: the default
    }
  }

  const saved = stored();
  const appearance = {
    palette: typeof saved.palette === "string" ? saved.palette : "navy",
    mode: MODES.includes(saved.mode) ? saved.mode : "system",
  };

  function draw() {
    root.dataset.theme = appearance.palette;
    root.dataset.mode = appearance.mode;
    const dark = appearance.mode === "dark" || (appearance.mode === "system" && systemDark.matches);
    root.classList.toggle("dark", dark);
  }

  // All at once: with transitions on, every button faded on its own clock through colours of
  // neither palette. Transitions stop, the new colours are forced in, and they come back.
  function redraw() {
    const style = document.createElement("style");
    style.textContent = "*,*::before,*::after{transition:none!important}";
    document.head.append(style);
    draw();
    getComputedStyle(document.body).opacity;
    setTimeout(() => style.remove(), 1);
  }

  document.addEventListener("appearance", ({ detail }) => {
    Object.assign(appearance, detail);
    try {
      localStorage.setItem(KEY, JSON.stringify(appearance));
    } catch {
      // storage full or blocked: the choice still holds for this visit
    }
    redraw();
  });
  systemDark.addEventListener("change", redraw);
  draw();
})();
