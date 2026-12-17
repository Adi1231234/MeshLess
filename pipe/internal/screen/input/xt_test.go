package input

import "testing"

func TestXTKeys(t *testing.T) {
	for keycode, want := range map[uint32]xtKey{
		0x1e:   {scan: 0x1e},                 // A
		0x0d:   {scan: 0x0d},                 // = (Equal), whatever the PC's layout puts there
		0xcd:   {scan: 0x4d, extended: true}, // Right: 0xE0 0x4D, the example in the RFB spec
		0xdb:   {scan: 0x5b, extended: true}, // left Win (noVNC's MetaLeft, 0xE0 0x5B)
		0x9d:   {scan: 0x1d, extended: true}, // right Ctrl
		0xd3:   {scan: 0x53, extended: true}, // Delete
		0xe0ff: {scan: 0xff, extended: true}, // an 0xE0 pair noVNC sends as is
	} {
		if got := xtKeyFor(keycode); got != want {
			t.Errorf("%#x: got %+v, want %+v", keycode, got, want)
		}
	}
}
