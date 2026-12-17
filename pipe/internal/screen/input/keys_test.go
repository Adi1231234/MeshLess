package input

import "testing"

func TestKeys(t *testing.T) {
	cases := []struct {
		keysym   uint32
		shortcut bool
		want     key
	}{
		{0xff0d, false, key{vk: 0x0d}},                 // Return
		{0xff52, false, key{vk: 0x26, extended: true}}, // Up
		{'5', false, key{vk: '5'}},                     // digits are keys, for PIN boxes
		{'a', false, key{char: 'a'}},                   // typed as itself
		{'c', true, key{vk: 'C'}},                      // Ctrl+C
		{0xce0, false, key{char: 'א'}},                 // Hebrew alef
		{0xffc9, false, key{vk: 0x7b}},                 // F12
		{0xffeb, false, key{vk: 0x5b, extended: true}}, // left Win (noVNC's Super_L)
		{0xffec, false, key{vk: 0x5c, extended: true}}, // right Win (Super_R)
		{0xffe7, false, key{vk: 0xa4}},                 // Meta_L: noVNC sends it for the left Alt
		{0xffe8, false, key{vk: 0xa5, extended: true}}, // Meta_R: the right Alt
		{0xff1b, false, key{vk: 0x1b}},                 // Escape, as in Ctrl+Shift+Esc
		{0xffc2, false, key{vk: 0x74}},                 // F5
	}
	for _, c := range cases {
		if got, ok := keyFor(c.keysym, c.shortcut); !ok || got != c.want {
			t.Errorf("%#x: got %+v", c.keysym, got)
		}
	}
}
