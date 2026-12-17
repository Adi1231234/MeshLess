package input

import (
	"unicode/utf16"

	"github.com/lxn/win"
)

// Key presses or releases a key the viewer sent: by its scan code when the viewer sent one
// (keycode, see scancode_windows.go), otherwise by its keysym (phones type characters that way).
func (in *Injector) Key(down bool, keysym, keycode uint32) {
	if keycode != 0 {
		in.scanKey(down, keycode)
		return
	}
	k, ok := keyFor(keysym, in.held.shortcut())
	if !ok {
		return
	}
	if k.char != 0 { // typed whole on the press, as one character
		if down {
			in.typeChar(k.char)
		}
		return
	}
	in.virtualKey(down, k)
}

func (in *Injector) virtualKey(down bool, k key) {
	scan, _, _ := procMapVirtualKey.Call(uintptr(k.vk), mapVKToScan)
	ev := win.KEYBDINPUT{WVk: k.vk, WScan: uint16(scan)} // the sign-in screen and remote sessions read the scan code
	if k.extended {
		ev.DwFlags |= win.KEYEVENTF_EXTENDEDKEY
	}
	in.press(down, k.vk, ev)
}

// press sends one key change, unless it completes a shortcut Windows takes only from a real
// keyboard: that one is carried out by its own call.
func (in *Injector) press(down bool, vk uint16, ev win.KEYBDINPUT) {
	if down {
		switch systemShortcutFor(vk, in.held) {
		case secureAttention:
			in.sendSAS()
			return
		case lockWorkstation:
			lockWorkStation() // the keys still go on, as in Chrome Remote Desktop: Windows ignores them
		}
	}
	in.held[vk] = down
	if !down {
		ev.DwFlags |= win.KEYEVENTF_KEYUP
	}
	in.sendKey(ev)
}

func (in *Injector) typeChar(r rune) {
	for _, unit := range utf16.Encode([]rune{r}) {
		for _, flags := range []uint32{win.KEYEVENTF_UNICODE, win.KEYEVENTF_UNICODE | win.KEYEVENTF_KEYUP} {
			in.sendKey(win.KEYBDINPUT{WScan: unit, DwFlags: flags})
		}
	}
}
