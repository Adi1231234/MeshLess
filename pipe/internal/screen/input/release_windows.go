package input

import "github.com/lxn/win"

// ReleaseAll lets go of every key and mouse button the viewer left down. A viewer can leave at
// any moment (a phone that loses its network while Ctrl is latched), and Windows keeps a key it
// was told is down until it hears otherwise: Ctrl would then stay pressed for whoever uses the
// PC next.
func (in *Injector) ReleaseAll() {
	for vk, down := range in.held {
		if down {
			in.virtualKey(false, heldKey(vk))
		}
	}
	var ev win.MOUSEINPUT
	for _, b := range buttons {
		if in.pressed&b.bit != 0 {
			ev.DwFlags |= b.up
		}
	}
	if ev.DwFlags != 0 {
		sendMouse(ev)
	}
	in.pressed = 0
}
