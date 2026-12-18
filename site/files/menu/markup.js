// The files' menu: what can be done to the entries picked, or to the folder, at the pointer, under
// a row's "more" button, or from the bottom on a phone (menu.css). A popover, so a click elsewhere
// or Esc closes it and it sits over everything.
import { addMarkup } from "../../lib/markup.js";

addMarkup(`
<div id="files-menu" popover>
  <p id="files-menu-title" dir="auto"></p>
  <div id="files-menu-items" role="menu"></div>
</div>
`);
