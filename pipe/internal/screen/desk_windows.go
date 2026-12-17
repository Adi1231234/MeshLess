package screen

import (
	"image"
	"unsafe"

	"github.com/kbinani/screenshot"
	"golang.org/x/sys/windows"
)

// desk follows the input desktop: the normal desktop, the UAC prompt or the sign-in screen,
// whichever is showing. The thread using it must stay on one OS thread (runtime.LockOSThread),
// since a thread, not a process, is attached to a desktop.
type desk struct {
	handle uintptr
	name   string
}

// follow attaches this thread to the desktop now showing, and reports whether it changed.
func (d *desk) follow() bool {
	h, _, _ := procOpenInputDesktop.Call(0, 0, windows.GENERIC_ALL)
	if h == 0 {
		return false // e.g. mid-switch: try again with the next frame or input
	}
	name := objectName(h)
	if name == d.name {
		_, _, _ = procCloseDesktop.Call(h)
		return false
	}
	if ok, _, _ := procSetThreadDesktop.Call(h); ok == 0 {
		_, _, _ = procCloseDesktop.Call(h)
		return false
	}
	if d.handle != 0 {
		_, _, _ = procCloseDesktop.Call(d.handle)
	}
	d.handle, d.name = h, name
	return true
}

// capture takes the primary screen of the current desktop.
func (d *desk) capture() (*image.RGBA, error) {
	w, h := screenSize()
	return screenshot.Capture(0, 0, w, h)
}

// userDesktop is the person's own desktop; the others in the window station are the sign-in
// and UAC screens (the secure desktop, "Winlogon").
const userDesktop = "Default"

// attachUserDesktop puts the calling thread, which has no window yet, on the person's desktop
// whichever desktop is showing.
func attachUserDesktop() error {
	name, _ := windows.UTF16PtrFromString(userDesktop)
	h, _, err := procOpenDesktop.Call(uintptr(unsafe.Pointer(name)), 0, 0, windows.GENERIC_ALL)
	if h == 0 {
		return err
	}
	if ok, _, err := procSetThreadDesktop.Call(h); ok == 0 {
		_, _, _ = procCloseDesktop.Call(h)
		return err
	}
	return nil
}

// userDesktopShowing reports whether the person's desktop has the input, not the secure one.
func userDesktopShowing() bool {
	h, _, _ := procOpenInputDesktop.Call(0, 0, windows.GENERIC_ALL)
	if h == 0 {
		return false
	}
	defer func() { _, _, _ = procCloseDesktop.Call(h) }()
	return objectName(h) == userDesktop
}
