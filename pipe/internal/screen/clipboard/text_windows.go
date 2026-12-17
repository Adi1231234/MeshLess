package clipboard

import (
	"errors"
	"strings"
	"time"
	"unsafe"

	"github.com/lxn/win"
	"golang.org/x/sys/windows"
)

// The calls lxn/win does not wrap.
var (
	procGetClipboardOwner = windows.NewLazySystemDLL("user32.dll").NewProc("GetClipboardOwner")
	procGlobalSize        = windows.NewLazySystemDLL("kernel32.dll").NewProc("GlobalSize")
)

// Another program may hold the clipboard open for a moment (a copy in progress) and Windows
// tells no one when it lets go, so opening is tried again a few times, briefly.
const (
	openTries = 20
	openPause = 10 * time.Millisecond
)

var errBusy = errors.New("another program holds the clipboard open")

func open(hwnd win.HWND) error {
	for try := 0; try < openTries; try++ {
		if win.OpenClipboard(hwnd) {
			return nil
		}
		time.Sleep(openPause)
	}
	return errBusy
}

// isOurs reports whether the clipboard's content was put there by this window.
func isOurs(hwnd win.HWND) bool {
	owner, _, _ := procGetClipboardOwner.Call()
	return win.HWND(owner) == hwnd
}

// readText is the clipboard's CF_UNICODETEXT, "" when it has none or more than MaxText.
func readText(hwnd win.HWND) (string, error) {
	if err := open(hwnd); err != nil {
		return "", err
	}
	defer win.CloseClipboard()
	if !win.IsClipboardFormatAvailable(win.CF_UNICODETEXT) {
		return "", nil
	}
	h := win.HGLOBAL(win.GetClipboardData(win.CF_UNICODETEXT))
	size, _, _ := procGlobalSize.Call(uintptr(h))
	p := win.GlobalLock(h)
	if p == nil || size < 2 || size/2 > MaxText {
		if p != nil {
			win.GlobalUnlock(h)
		}
		return "", nil
	}
	defer win.GlobalUnlock(h)
	text := windows.UTF16ToString(unsafe.Slice((*uint16)(p), size/2)) // up to its NUL
	if len(text) > MaxText {
		return "", nil
	}
	return text, nil
}

// writeText makes text the clipboard's only content, as CF_UNICODETEXT; Windows makes the
// other text formats from it when a program asks for them.
func writeText(hwnd win.HWND, text string) error {
	utf16, err := windows.UTF16FromString(strings.ReplaceAll(text, "\x00", ""))
	if err != nil {
		return err
	}
	if err := open(hwnd); err != nil {
		return err
	}
	defer win.CloseClipboard()
	if !win.EmptyClipboard() { // and this window becomes the clipboard's owner
		return errors.New("EmptyClipboard failed")
	}
	bytes := uintptr(len(utf16)) * 2
	h := win.GlobalAlloc(win.GMEM_MOVEABLE, bytes)
	p := win.GlobalLock(h)
	if p == nil {
		win.GlobalFree(h)
		return errors.New("GlobalAlloc failed")
	}
	copy(unsafe.Slice((*uint16)(p), len(utf16)), utf16)
	win.GlobalUnlock(h)
	if win.SetClipboardData(win.CF_UNICODETEXT, win.HANDLE(h)) == 0 {
		win.GlobalFree(h) // the clipboard took it only on success
		return errors.New("SetClipboardData failed")
	}
	return nil
}
