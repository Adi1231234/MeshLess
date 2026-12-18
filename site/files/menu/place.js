// Where a menu opened at a point goes, as a computer's own menus do: from the point towards the
// line's end and down, turned the other way where that leaves the window, and always inside it.
const MARGIN = 8;

function along(point, size, room, forward) {
  const fits = (start) => start >= MARGIN && start + size <= room - MARGIN;
  const ahead = forward ? point : point - size;
  const behind = forward ? point - size : point;
  const start = fits(ahead) ? ahead : fits(behind) ? behind : ahead;
  return Math.max(MARGIN, Math.min(start, room - MARGIN - size));
}

/** The {left, top} of a menu of `size` ({width, height}) opened at `point` ({x, y}) in a window
 *  of `room` ({width, height}); `rtl` opens it towards the left. */
export const place = (point, size, room, rtl = false) => ({
  left: along(point.x, size.width, room.width, !rtl),
  top: along(point.y, size.height, room.height, true),
});
