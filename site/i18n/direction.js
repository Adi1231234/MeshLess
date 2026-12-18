// A number written in the page's language (a size, a date, a speed) set apart from the line it
// goes in, so it reads its own way, as its first letter says (Unicode's first strong isolate). A
// Hebrew size or date holds Latin letters or none ("1.5 MB", "18.12.2026, 15:04") and would read
// backwards in a right-to-left line ("MB 1.5"); an Arabic one, and a Hebrew "190 בייט", read
// right to left, as they should.

/** `text` as a part of a line that reads its own way. */
export const isolated = (text) => `⁨${text}⁩`;
