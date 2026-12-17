package input

import (
	"time"
	"unsafe"

	"github.com/lxn/win"
)

// Injector types and clicks with SendInput on the desktop the calling thread is attached to.
type Injector struct {
	pressed uint8     // the RFB buttons down now
	held    modifiers // the keys down now
	sendSAS func()    // Ctrl+Alt+Del: only a service may send it (see internal/session)
	keys    pace      // key events go keyGap apart (pace.go)
}

// New makes an Injector that asks for Ctrl+Alt+Del with sendSAS.
func New(sendSAS func()) *Injector {
	return &Injector{held: modifiers{}, sendSAS: sendSAS, keys: pace{gap: keyGap, sleep: time.Sleep}}
}

// Each RFB button bit and the mouse flags for pressing and releasing it.
var buttons = []struct {
	bit      uint8
	down, up uint32
}{
	{1, win.MOUSEEVENTF_LEFTDOWN, win.MOUSEEVENTF_LEFTUP},
	{2, win.MOUSEEVENTF_MIDDLEDOWN, win.MOUSEEVENTF_MIDDLEUP},
	{4, win.MOUSEEVENTF_RIGHTDOWN, win.MOUSEEVENTF_RIGHTUP},
}

// The RFB button bits that turn the wheel one notch (WHEEL_DELTA) up and down.
var wheel = []struct {
	bit  uint8
	step int32
}{{8, 120}, {16, -120}}

// Pointer moves the pointer to x, y on a screen of width by height and presses or lets go of
// the buttons whose bit in mask changed; the bits 8 and 16 turn the wheel up and down.
func (in *Injector) Pointer(mask uint8, x, y, width, height int) {
	ev := win.MOUSEINPUT{DwFlags: win.MOUSEEVENTF_MOVE | win.MOUSEEVENTF_ABSOLUTE,
		Dx: int32(x * 65535 / max(width-1, 1)), Dy: int32(y * 65535 / max(height-1, 1))}
	for _, b := range buttons {
		switch {
		case mask&b.bit != 0 && in.pressed&b.bit == 0:
			ev.DwFlags |= b.down
		case mask&b.bit == 0 && in.pressed&b.bit != 0:
			ev.DwFlags |= b.up
		}
	}
	sendMouse(ev)
	for _, w := range wheel {
		if mask&w.bit != 0 && in.pressed&w.bit == 0 {
			sendMouse(win.MOUSEINPUT{DwFlags: win.MOUSEEVENTF_WHEEL, MouseData: uint32(w.step)})
		}
	}
	in.pressed = mask
}

func sendMouse(mi win.MOUSEINPUT) {
	ev := win.MOUSE_INPUT{Type: win.INPUT_MOUSE, Mi: mi}
	win.SendInput(1, unsafe.Pointer(&ev), int32(unsafe.Sizeof(ev)))
}

func (in *Injector) sendKey(ki win.KEYBDINPUT) {
	in.keys.wait(time.Now())
	ev := win.KEYBD_INPUT{Type: win.INPUT_KEYBOARD, Ki: ki}
	win.SendInput(1, unsafe.Pointer(&ev), int32(unsafe.Sizeof(ev)))
}
