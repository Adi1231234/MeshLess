// What the viewer knows of the PC's monitors, from the PC's ExtendedDesktopSize messages
// (docs/protocol.md, "The screen's monitors"), and the request for each choice of view.

export const ALL = 0; // the choice of every monitor together; a monitor's choice is its id

const same = (a, b) => a.width === b.width && a.height === b.height
  && a.screens.length === b.screens.length
  && a.screens.every((s, i) => ["id", "x", "y", "width", "height"].every((k) => s[k] === b.screens[i][k]));

export function monitorViews() {
  let all = null; // the All view: {width, height, screens}, screens primary first
  let view = null; // the view the viewer shows now
  let pending = 0; // requests the PC has not answered yet

  // A reason 0 message showing one known monitor while a request is open: the PC showing a
  // request this viewer made before its latest one. Any other is All (its screens are every monitor).
  const isAsked = (shown) => pending > 0 && shown.screens.length === 1 && all.screens.some((s) =>
    s.id === shown.screens[0].id && s.width === shown.width && s.height === shown.height);

  return {
    // Takes one message ({reason, status, width, height, screens}). Returns "changed" when the
    // PC's monitors changed (the view is back to All), "refused" when the PC said no to the last
    // request still open and kept the view, else null. A PC with one monitor never gets either.
    take(message) {
      const shown = { width: message.width, height: message.height, screens: message.screens };
      if (message.reason === 1) {
        pending = Math.max(0, pending - 1);
        if (message.status === 0) view = shown;
        // A "no" carrying another view was overtaken by a monitors change, told next.
        return message.status !== 0 && pending === 0 && view && same(view, shown) ? "refused" : null;
      }
      if (isAsked(shown)) {
        view = shown;
        return null;
      }
      // Else it is All, even when it looks like the one monitor on show: the PC repeats a view
      // only after a whole-picture request, which noVNC sends once, before its first message.
      const before = all;
      all = view = shown;
      const changed = before && !same(before, shown);
      return changed && (before.screens.length > 1 || shown.screens.length > 1) ? "changed" : null;
    },
    // The PC's monitors (in the All view's coordinates), primary first; none before it is known.
    monitors: () => (all ? all.screens : []),
    // The size of the All view.
    allSize: () => (all ? { width: all.width, height: all.height } : null),
    // ALL, or the id of the one monitor shown.
    choice: () => (!view || same(view, all) ? ALL : view.screens[0].id),
    // The SetDesktopSize request for a choice, counted as open until the PC answers it.
    ask(choice) {
      pending += 1;
      if (choice === ALL) return all;
      const { id, width, height } = all.screens.find((s) => s.id === choice);
      return { width, height, screens: [{ id, x: 0, y: 0, width, height }] };
    },
  };
}
