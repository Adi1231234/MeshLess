package input

// keycodePause is the keycode noVNC sends for Pause (see scanKey).
const keycodePause = 0xc6

// An xtKey is a key as a PC keyboard sends it: its set-1 scan code, after 0xE0 or not.
type xtKey struct {
	scan     uint16
	extended bool
}

// xtKeyFor decodes a keycode of the QEMU Extended Key Event: a one-byte scan code is itself,
// and the second byte of an 0xE0 pair comes with its high bit set (0xcd is 0xE0 0x4D, Right).
// noVNC sends an 0xE0 pair whose second byte has the high bit set as the two bytes.
func xtKeyFor(keycode uint32) xtKey {
	switch {
	case keycode&0xff00 == 0xe000:
		return xtKey{scan: uint16(keycode & 0xff), extended: true}
	case keycode >= 0x80:
		return xtKey{scan: uint16(keycode & 0x7f), extended: true}
	}
	return xtKey{scan: uint16(keycode)}
}
