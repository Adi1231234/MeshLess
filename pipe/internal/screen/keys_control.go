package screen

// controlKeysym turns the Unicode keysym of a control character into the keysym of its key.
// A phone keyboard gives only text, so a viewer that reads keys from text sends a new line or
// a tab as the character U+000A or U+0009; Windows must get the Return or Tab key for them,
// not a character typed into the window. X11 keeps these keys at 0xff00 plus their ASCII code.
func controlKeysym(keysym uint32) uint32 {
	if keysym&0xff000000 != 0x01000000 {
		return keysym
	}
	switch c := keysym & 0xffffff; {
	case c == '\n':
		return 0xff0d // Return: a new line is what Enter types
	case c == 0x7f:
		return 0xffff // Delete
	case c < 0x20:
		return 0xff00 | c // BackSpace, Tab, Return, Escape
	}
	return keysym
}
