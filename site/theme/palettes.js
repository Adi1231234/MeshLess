// The palettes the page can be drawn in, in the order the switcher offers them. Only ids live
// here: each one's colours are its own file in palettes/, read by `[data-theme="<id>"]`, and its
// name and description are page texts (theme.palette.<id>.name and .about in i18n/locales/).
export const PALETTES = ["navy", "graphite", "paper", "sage", "clay", "gruvbox"];

// Light, dark, or whatever the computer is set to (theme.mode.<id>), with the sprite icon each
// one shows.
export const MODES = [
  { id: "light", icon: "i-sun" },
  { id: "dark", icon: "i-moon" },
  { id: "system", icon: "i-monitor" },
];
