package screen

import (
	"unicode/utf16"
	"unsafe"
)

// INPUT for SendInput, laid out as on 64-bit Windows: both kinds are 40 bytes.
type mouseInput struct {
	kind            uint32
	_               uint32
	dx, dy          int32
	data, flags, at uint32
	extra           uintptr
}

type keyInput struct {
	kind      uint32
	_         uint32
	vk, scan  uint16
	flags, at uint32
	extra     uintptr
	_         [8]byte
}

const (
	inputMouse, inputKeyboard = 0, 1
	mouseMove, mouseAbsolute  = 0x0001, 0x8000
	mouseWheel                = 0x0800
	keyExtended, keyUp        = 0x0001, 0x0002
	keyUnicode                = 0x0004
	wheelStep                 = 120
)

// Each RFB button bit and the mouse flags for pressing and releasing it.
var buttons = []struct {
	bit      uint8
	down, up uint32
}{
	{1, 0x0002, 0x0004}, {2, 0x0020, 0x0040}, {4, 0x0008, 0x0010}, // left, middle, right
}

// input types and clicks on the desktop the calling thread is attached to.
type input struct {
	pressed uint8           // the RFB buttons down now
	held    map[uint16]bool // the virtual keys down now
	sendSAS func()          // Ctrl+Alt+Del: only a service may send it (see internal/session)
}

func (in *input) pointer(m message, width, height int) {
	ev := mouseInput{kind: inputMouse, flags: mouseMove | mouseAbsolute,
		dx: int32(m.x * 65535 / max(width-1, 1)), dy: int32(m.y * 65535 / max(height-1, 1))}
	for _, b := range buttons {
		switch {
		case m.buttons&b.bit != 0 && in.pressed&b.bit == 0:
			ev.flags |= b.down
		case m.buttons&b.bit == 0 && in.pressed&b.bit != 0:
			ev.flags |= b.up
		}
	}
	send(unsafe.Pointer(&ev))
	for bit, step := range map[uint8]int32{8: wheelStep, 16: -wheelStep} { // wheel up, down
		if m.buttons&bit != 0 && in.pressed&bit == 0 {
			wheel := mouseInput{kind: inputMouse, flags: mouseWheel, data: uint32(step)}
			send(unsafe.Pointer(&wheel))
		}
	}
	in.pressed = m.buttons
}

func (in *input) key(m message) {
	shortcut := in.held[0xa2] || in.held[0xa3] || in.held[0xa4] || in.held[0xa5] || in.held[0x5b] || in.held[0x5c]
	if m.keysym == keysymDelete && m.down && (in.held[0xa2] || in.held[0xa3]) && (in.held[0xa4] || in.held[0xa5]) {
		in.sendSAS()
		return
	}
	k, ok := keyFor(m.keysym, shortcut)
	if !ok {
		return
	}
	if k.char != 0 { // typed whole on the press, as one character
		if m.down {
			typeChar(k.char)
		}
		return
	}
	in.press(k, m.down)
}

// press puts a virtual key down or up, and remembers which keys are down.
func (in *input) press(k key, down bool) {
	in.held[k.vk] = down
	ev := keyInput{kind: inputKeyboard, vk: k.vk}
	scan, _, _ := procMapVirtualKey.Call(uintptr(k.vk), 0)
	ev.scan = uint16(scan) // the sign-in screen and remote sessions read the scan code
	if k.extended {
		ev.flags |= keyExtended
	}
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

func send(ev unsafe.Pointer) {
	_, _, _ = procSendInput.Call(1, uintptr(ev), 40)
}
