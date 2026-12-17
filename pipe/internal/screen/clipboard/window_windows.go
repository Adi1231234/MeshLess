package clipboard

import (
	"errors"
	"syscall"
	"unsafe"

	"github.com/lxn/win"
	"golang.org/x/sys/windows"
)

// wmSet wakes the window's thread to carry out the Sets waiting.
const wmSet = win.WM_APP + 1

// newWindow makes a message-only window (no picture, never shown) whose messages go to proc.
func newWindow(proc func(hwnd win.HWND, msg uint32, wParam, lParam uintptr) uintptr) (win.HWND, error) {
	name, _ := windows.UTF16PtrFromString("MeshLessClipboard")
	instance := win.GetModuleHandle(nil)
	class := win.WNDCLASSEX{LpfnWndProc: syscall.NewCallback(proc), HInstance: instance, LpszClassName: name}
	class.CbSize = uint32(unsafe.Sizeof(class))
	if win.RegisterClassEx(&class) == 0 {
		return 0, errors.New("RegisterClassEx failed")
	}
	hwnd := win.CreateWindowEx(0, name, name, 0, 0, 0, 0, 0, win.HWND_MESSAGE, 0, instance, nil)
	if hwnd == 0 {
		return 0, errors.New("CreateWindowEx failed")
	}
	return hwnd, nil
}

// proc acts on the window's messages: a change of the clipboard, and Sets to carry out.
func (w *Watcher) proc(hwnd win.HWND, msg uint32, wParam, lParam uintptr) uintptr {
	switch msg {
	case win.WM_CLIPBOARDUPDATE:
		w.changed(false)
		return 0
	case wmSet:
		w.serveSets()
		return 0
	}
	return win.DefWindowProc(hwnd, msg, wParam, lParam)
}
