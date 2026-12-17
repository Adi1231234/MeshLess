// A phone's browser bar takes the page's own colour, in every palette and mode: it follows the
// marks boot.js puts on <html> as they change. A classic script in <head> after the style sheets
// (a script waits for them), so the bar is already in the page's colour at the first paint.
(() => {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  const paint = () => (meta.content = getComputedStyle(root).getPropertyValue("--color-surface").trim());
  new MutationObserver(paint).observe(root, { attributeFilter: ["data-theme", "class"] });
  paint();
})();
