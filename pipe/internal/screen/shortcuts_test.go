package screen

import "testing"

func TestSystemShortcuts(t *testing.T) {
	cases := []struct {
		keysym uint32
		held   []uint16
		want   systemShortcut
	}{
		{0xffff, []uint16{vkLControl, vkLAlt}, secureAttention}, // Delete
		{0xffff, []uint16{vkRControl, vkRAlt}, secureAttention},
		{0xffff, []uint16{vkLControl}, noSystemShortcut},
		{'l', []uint16{vkLWin}, lockWorkstation},
		{'L', []uint16{vkRWin}, lockWorkstation},
		{'l', []uint16{vkLControl}, noSystemShortcut},
		{'r', []uint16{vkLWin}, noSystemShortcut}, // Win+R is typed: Windows takes it from SendInput
	}
	for _, c := range cases {
		held := modifiers{}
		for _, vk := range c.held {
			held[vk] = true
		}
		k, _ := keyFor(c.keysym, held.shortcut()) // the keysym path; the scan code path is in scancode_windows_test.go
		if got := systemShortcutFor(k.vk, held); got != c.want {
			t.Errorf("%#x with %#x: got %d, want %d", c.keysym, c.held, got, c.want)
		}
	}
}

// The keys of a shortcut reach Windows as virtual keys: the modifier first, then the letter.
func TestShortcutKeys(t *testing.T) {
	cases := []struct {
		modifier uint32
		letter   uint32
		want     uint16
	}{
		{0xffeb, 'r', 'R'},     // Win+R
		{0xffec, 'e', 'E'},     // right Win+E
		{0xffe9, 0xffc1, 0x73}, // Alt+F4
		{0xffe9, 0xff09, 0x09}, // Alt+Tab
		{0xffe3, 'w', 'W'},     // Ctrl+W
	}
	for _, c := range cases {
		mod, _ := keyFor(c.modifier, false)
		held := modifiers{mod.vk: true}
		if got, ok := keyFor(c.letter, held.shortcut()); !ok || got.vk != c.want {
			t.Errorf("%#x+%#x: got %+v, want vk %#x", c.modifier, c.letter, got, c.want)
		}
	}
}
