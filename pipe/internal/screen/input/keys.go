// Package input types and clicks on a Windows desktop for the screen helper's viewer: keys by
// their scan code, so the PC's own layout and shortcuts apply, or by their X11 keysym (a
// phone's keyboard), and the pointer with its buttons and wheel.
package input

// A key the viewer pressed, as Windows takes it: a virtual-key code (with the flag for keys on
// the extended part of the keyboard), or a character typed as itself.
type key struct {
	vk       uint16
	extended bool
	char     rune
}

// specialKeys maps X11 keysyms (what VNC sends) to Windows virtual-key codes.
var specialKeys = map[uint32]key{
	0xff08: {vk: 0x08}, 0xff09: {vk: 0x09}, 0xff0d: {vk: 0x0d}, 0xff1b: {vk: 0x1b}, // BackSpace Tab Return Escape
	0xff13: {vk: 0x13}, 0xff61: {vk: 0x2c}, 0xff14: {vk: 0x91}, 0xff7f: {vk: 0x90}, // Pause Print ScrollLock NumLock
	0xffe5: {vk: 0x14}, 0x0020: {vk: 0x20}, // Caps_Lock space
	0xff63: {vk: 0x2d, extended: true}, 0xffff: {vk: 0x2e, extended: true}, // Insert Delete
	0xff50: {vk: 0x24, extended: true}, 0xff57: {vk: 0x23, extended: true}, // Home End
	0xff55: {vk: 0x21, extended: true}, 0xff56: {vk: 0x22, extended: true}, // Page_Up Page_Down
	0xff51: {vk: 0x25, extended: true}, 0xff52: {vk: 0x26, extended: true}, // Left Up
	0xff53: {vk: 0x27, extended: true}, 0xff54: {vk: 0x28, extended: true}, // Right Down
	0xffe1: {vk: 0xa0}, 0xffe2: {vk: 0xa1}, 0xffe3: {vk: 0xa2}, 0xffe4: {vk: 0xa3, extended: true}, // Shift, Control
	0xffe9: {vk: 0xa4}, 0xffea: {vk: 0xa5, extended: true}, 0xfe03: {vk: 0xa5, extended: true}, // Alt, AltGr
	0xffe7: {vk: 0xa4}, 0xffe8: {vk: 0xa5, extended: true}, // Meta: noVNC's name for an Alt key the browser calls Meta
	0xffeb: {vk: 0x5b, extended: true}, 0xffec: {vk: 0x5c, extended: true}, 0xff67: {vk: 0x5d, extended: true}, // Win Menu
	0xff8d: {vk: 0x0d, extended: true}, 0xffaa: {vk: 0x6a}, 0xffab: {vk: 0x6b}, // keypad Enter * +
	0xffad: {vk: 0x6d}, 0xffae: {vk: 0x6e}, 0xffaf: {vk: 0x6f, extended: true}, // keypad - . /
}

// keyFor turns a keysym into a key. Letters and digits are virtual keys when a shortcut needs
// them (and digits always, for PIN boxes); other characters are typed as themselves, whatever
// the PC's keyboard layout. ok is false for keysyms this does not know.
func keyFor(keysym uint32, shortcut bool) (k key, ok bool) {
	keysym = controlKeysym(keysym)
	if k, ok := specialKeys[keysym]; ok {
		return k, true
	}
	switch {
	case keysym >= 0xffbe && keysym <= 0xffc9: // F1-F12
		return key{vk: uint16(0x70 + keysym - 0xffbe)}, true
	case keysym >= 0xffb0 && keysym <= 0xffb9: // keypad 0-9
		return key{vk: uint16(0x60 + keysym - 0xffb0)}, true
	}
	r := keysymRune(keysym)
	switch {
	case r >= '0' && r <= '9':
		return key{vk: uint16(r)}, true
	case shortcut && r >= 'a' && r <= 'z':
		return key{vk: uint16(r - 'a' + 'A')}, true
	case shortcut && r >= 'A' && r <= 'Z':
		return key{vk: uint16(r)}, true
	case r > 0:
		return key{char: r}, true
	}
	return key{}, false
}

// keysymRune is the character a keysym stands for, or 0.
func keysymRune(keysym uint32) rune {
	switch {
	case keysym >= 0x20 && keysym <= 0x7e, keysym >= 0xa0 && keysym <= 0xff: // Latin-1
		return rune(keysym)
	case keysym&0xff000000 == 0x01000000: // any Unicode character
		return rune(keysym & 0xffffff)
	}
	return legacyKeysyms[keysym] // Cyrillic, Greek, Arabic, Hebrew...: 0 when unknown
}

// heldKey is the key a virtual-key code that is down was pressed as. The extended flag is
// part of how Windows names a key (right Ctrl, the Windows keys), so a key is let go of the
// way it was pressed.
func heldKey(vk uint16) key {
	for _, k := range specialKeys {
		if k.vk == vk && k.extended {
			return k
		}
	}
	return key{vk: vk}
}
