package input

import "github.com/lxn/win"

const (
	vkPause      = 0x13
	keycodePause = 0xc6 // the keycode noVNC sends for Pause
)

// scanKey presses or releases a key by its scan code, as a keyboard does, so the PC's own
// layout makes the character and every shortcut is the PC's (Ctrl+=, Win+., Alt+Shift).
func (in *Injector) scanKey(down bool, keycode uint32) {
	// Pause is the one key a keyboard sends as 0xE1 0x1D 0x45, which SendInput cannot express
	// (0xE0 0x46, its keycode, is Ctrl+Break), so it goes as its virtual key; with Ctrl it is
	// Break, which is 0xE0 0x46 indeed.
	if keycode == keycodePause && !in.held.ctrl() {
		in.virtualKey(down, key{vk: vkPause})
		return
	}
	xt := xtKeyFor(keycode)
	ev := win.KEYBDINPUT{WScan: xt.scan, DwFlags: win.KEYEVENTF_SCANCODE}
	if xt.extended {
		ev.DwFlags |= win.KEYEVENTF_EXTENDEDKEY
	}
	in.press(down, scanVK(xt), ev)
}

// scanVK is the virtual key the PC's layout makes of a scan code, to know the modifiers held
// and the shortcuts Windows takes only from a real keyboard (Ctrl+Alt+Del, Win+L).
func scanVK(xt xtKey) uint16 {
	code := uintptr(xt.scan)
	if xt.extended {
		code |= 0xe000
	}
	vk, _, _ := procMapVirtualKey.Call(code, mapScanToVKEx)
	return uint16(vk)
}
