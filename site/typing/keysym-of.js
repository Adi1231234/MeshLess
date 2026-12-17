// The key a typed character goes to the PC as. A new line is the Return key. Any other character
// goes as its own keysym, never as the key it shares on a PC keyboard, so "@" stays "@" whatever
// the PC's layout (the pipe types it); one with no keysym of its own (Hebrew vowel points, an
// emoji) goes as its Unicode keysym, 0x01000000 plus its code point.
import KeyTable from "novnc/core/input/keysym.js";
import keysyms from "novnc/core/input/keysymdef.js";

export const keysymOf = (char) => (char === "\n" ? KeyTable.XK_Return : keysyms.lookup(char.codePointAt(0)));
