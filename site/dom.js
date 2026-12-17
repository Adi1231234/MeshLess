// The page's elements, and which of its two views (the PC list or one screen) is on show.
export const $ = (id) => document.getElementById(id);

export function showView(name) {
  document.body.dataset.view = name;
}
