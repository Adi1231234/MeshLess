// What the site sends on a PC's "shell" channel (docs/protocol.md, ttyd's framing): each message
// one frame, "0" and keystrokes, or "1" and the terminal's size. The PC answers with its console's
// output as it comes, VT sequences included, with no prefix.

export const keysFrame = (keys) => `0${keys}`;

export const sizeFrame = (columns, rows) => `1${JSON.stringify({ columns, rows })}`;

// The keys a phone's keyboard lacks, as a terminal sends them. Arrows depend on the mode the
// program asked for (DECCKM): "ESC O A" in application mode, "ESC [ A" otherwise.
const ARROWS = { up: "A", down: "B", right: "C", left: "D" };

export const arrowKeys = (direction, applicationMode) => `\x1b${applicationMode ? "O" : "["}${ARROWS[direction]}`;

export const KEYS = { esc: "\x1b", tab: "\t", ctrlC: "\x03" };
