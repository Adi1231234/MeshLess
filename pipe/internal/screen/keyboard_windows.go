package screen

import (
	"unicode/utf16"
	"unsafe"
)

// key types a key the viewer pressed or released: by its scan code when the viewer sent one
// (scancode_windows.go), otherwise by its keysym (phones type characters that way).
func (in *input) key(m message) {
	if m.keycode != 0 {
		in.scanKey(m)
		return
	}
	k, ok := keyFor(m.keysym, in.held.shortcut())
	if !ok {
		return
	}
	if k.char != 0 { // typed whole on the press, as one character
		if m.down {
			typeChar(k.char)
		}
		return
	}
	in.virtualKey(m.down, k)
}

func (in *input) virtualKey(down bool, k key) {
	scan, _, _ := procMapVirtualKey.Call(uintptr(k.vk), mapVKToScan)
	ev := keyInput{vk: k.vk, scan: uint16(scan)} // the sign-in screen and remote sessions read the scan code
	if k.extended {
		ev.flags |= keyExtended
	}
	in.press(down, k.vk, ev)
}

// press sends one key change, unless it completes a shortcut Windows takes only from a real
// keyboard: that one is carried out by its own call.
func (in *input) press(down bool, vk uint16, ev keyInput) {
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
	ev.kind = inputKeyboard
	if !down {
		ev.flags |= keyUp
	}
	send(unsafe.Pointer(&ev))
}

func typeChar(r rune) {
	for _, unit := range utf16.Encode([]rune{r}) {
		for _, flags := range []uint32{keyUnicode, keyUnicode | keyUp} {
			ev := keyInput{kind: inputKeyboard, scan: unit, flags: flags}
			send(unsafe.Pointer(&ev))
		}
	}
}
