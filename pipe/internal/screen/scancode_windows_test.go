package screen

import "testing"

// The scan code path finds the modifiers and the system shortcuts by the virtual keys Windows
// makes of the scan codes.
func TestScanCodeShortcuts(t *testing.T) {
	vk := func(keycode uint32) uint16 { return scanVK(xtKeyFor(keycode)) }
	if got := []uint16{vk(0x1d), vk(0x9d), vk(0x38), vk(0xb8), vk(0xdb), vk(0xdc)}; got[0] != vkLControl ||
		got[1] != vkRControl || got[2] != vkLAlt || got[3] != vkRAlt || got[4] != vkLWin || got[5] != vkRWin {
		t.Fatalf("modifiers: got %#x", got)
	}
	ctrlAlt := modifiers{vk(0x1d): true, vk(0x38): true}
	if systemShortcutFor(vk(0xd3), ctrlAlt) != secureAttention { // Delete
		t.Error("Ctrl+Alt+Delete by scan code is not Ctrl+Alt+Del")
	}
	if systemShortcutFor(vk(0x53), ctrlAlt) != secureAttention { // keypad Del, as on a keyboard
		t.Error("Ctrl+Alt+keypad Del by scan code is not Ctrl+Alt+Del")
	}
	if systemShortcutFor(vk(0x26), modifiers{vk(0xdb): true}) != lockWorkstation { // L
		t.Error("Win+L by scan code does not lock")
	}
}
