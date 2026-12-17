// Where the drawn pointer's image goes in the element that holds the picture, in CSS pixels:
// its hotspot on the spot, or null while the spot is outside the part of the picture on show.
// `picture` and `host` are their page boxes, `at` the spot on the picture, `hot` the hotspot.
export function placeOf(picture, host, at, hot) {
  if (at.x < 0 || at.y < 0 || at.x >= picture.width || at.y >= picture.height) return null;
  return { x: picture.left - host.left + at.x - hot.x, y: picture.top - host.top + at.y - hot.y };
}
