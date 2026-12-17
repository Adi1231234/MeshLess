package input

import (
	"image"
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

// Pointer moves the pointer to at on the virtual desktop (every monitor; the primary one's top
// left is 0,0) and presses or lets go of the buttons whose bit in mask changed; the bits 8 and
// 16 turn the wheel up and down.
func (in *Injector) Pointer(mask uint8, at image.Point) {
	ev := win.MOUSEINPUT{DwFlags: win.MOUSEEVENTF_MOVE | win.MOUSEEVENTF_ABSOLUTE | win.MOUSEEVENTF_VIRTUALDESK}
	ev.Dx, ev.Dy = onVirtualDesk(at)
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

// onVirtualDesk is where at is in SendInput's absolute units, 0 to 65535 across the virtual
// desktop.
func onVirtualDesk(at image.Point) (int32, int32) {
	metric := func(i int32) int64 { return int64(win.GetSystemMetrics(i)) }
	x, y := metric(win.SM_XVIRTUALSCREEN), metric(win.SM_YVIRTUALSCREEN)
	w, h := metric(win.SM_CXVIRTUALSCREEN), metric(win.SM_CYVIRTUALSCREEN)
	return int32((int64(at.X) - x) * 65535 / max(w-1, 1)), int32((int64(at.Y) - y) * 65535 / max(h-1, 1))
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
