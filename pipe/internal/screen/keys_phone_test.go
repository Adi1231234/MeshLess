package screen

import "testing"

// The keysyms a phone sends, read from the text its keyboard typed (site/typing).
func TestPhoneKeysyms(t *testing.T) {
	cases := []struct {
		keysym uint32
		want   key
	}{
		{'@', key{char: '@'}},                              // a character, never the key it shares with 2
		{0xe9, key{char: 'é'}},                             // Latin-1
		{0xcf9, key{char: 'ש'}},                            // Hebrew shin
		{0xcfa, key{char: 'ת'}},                            // Hebrew tav, the last letter
		{0x01000000 | 0x20ac, key{char: '€'}},              // any other character, as Unicode
		{0x01000000 | 0x1f600, key{char: '😀'}},             // beyond the BMP: typed as two UTF-16 units
		{0x01000000 | '\n', key{vk: 0x0d}},                 // a new line is Return
		{0x01000000 | '\t', key{vk: 0x09}},                 // Tab
		{0x01000000 | 0x08, key{vk: 0x08}},                 // BackSpace
		{0x01000000 | 0x1b, key{vk: 0x1b}},                 // Escape
		{0x01000000 | 0x7f, key{vk: 0x2e, extended: true}}, // Delete
	}
	for _, c := range cases {
		if got, ok := keyFor(c.keysym, false); !ok || got != c.want {
			t.Errorf("%#x: got %+v, %v, want %+v", c.keysym, got, ok, c.want)
		}
	}
	if _, ok := keyFor(0x01000001, false); ok {
		t.Error("a control character with no key must be dropped, not typed")
	}
}

func TestHeldKeyKeepsTheExtendedFlag(t *testing.T) {
	for vk, want := range map[uint16]key{
		0xa2: {vk: 0xa2}, 0xa3: {vk: 0xa3, extended: true}, // left, right Ctrl
		0x5b: {vk: 0x5b, extended: true}, 0xa4: {vk: 0xa4}, // Win, left Alt
	} {
		if got := heldKey(vk); got != want {
			t.Errorf("%#x: got %+v, want %+v", vk, got, want)
		}
	}
}
