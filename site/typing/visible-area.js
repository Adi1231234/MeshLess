// The screen view keeps to the part of the page the phone's keyboard leaves visible, so the
// picture and the keys row stay above it. Android shrinks the page itself
// (interactive-widget=resizes-content in index.html); iOS shrinks only the visual viewport and
// may move it, so the view follows that viewport's size and place (screen.css).
export function followVisibleArea() {
  const area = window.visualViewport;
  if (!area) return;
  const style = document.documentElement.style;
  const follow = () => {
    style.setProperty("--visible-height", `${area.height}px`);
    style.setProperty("--visible-top", `${area.offsetTop}px`);
  };
  area.addEventListener("resize", follow);
  area.addEventListener("scroll", follow);
  follow();
}
