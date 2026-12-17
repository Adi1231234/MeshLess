// The page keeps its choices in this browser under "meshless.<name>". Until December 2026 two of
// them had other names; this moves a choice kept under an old name, once, before anything reads it
// (a classic script, first in <head>). It can go once no browser that used the page then is left.
(() => {
  const MOVED = { "meshless:appearance": "meshless.appearance", i18nextLng: "meshless.language" };
  try {
    for (const [old, key] of Object.entries(MOVED)) {
      const value = localStorage.getItem(old);
      if (value === null) continue;
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
      localStorage.removeItem(old);
    }
  } catch {
    // storage blocked: there is nothing kept to move
  }
})();
