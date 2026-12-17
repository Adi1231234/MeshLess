package screen

import "unsafe"

// letGo releases every key and mouse button the viewer left down. A viewer can leave at any
// moment (a phone that loses its network while Ctrl is latched), and Windows keeps a key it
// was told is down until it hears otherwise: Ctrl would then stay pressed for whoever uses
// the PC next.
func (v *viewer) letGo() {
	v.desk.follow()
	v.in.releaseAll()
}

func (in *input) releaseAll() {
	for vk, down := range in.held {
		if down {
			in.virtualKey(false, heldKey(vk))
		}
	}
	ev := mouseInput{kind: inputMouse}
	for _, b := range buttons {
		if in.pressed&b.bit != 0 {
			ev.flags |= b.up
		}
	}
	if ev.flags != 0 {
		send(unsafe.Pointer(&ev))
	}
	in.pressed = 0
}
