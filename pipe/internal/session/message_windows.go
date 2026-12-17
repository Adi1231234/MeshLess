package session

import (
	"errors"
	"unsafe"

	"golang.org/x/sys/windows"
)

var sendMessage = windows.NewLazySystemDLL("wtsapi32.dll").NewProc("WTSSendMessageW")

// What WTSSendMessage answers when it did not wait. With one OK button a box that timed out
// answers IDOK like a closed one (measured), so a timeout cannot be told apart.
const idAsync = 32001

// Message shows a message box on the PC's screen, on top, with one OK button, the way msg.exe
// does. It closes itself after seconds, or stays until closed when 0. With wait it returns
// "closed" once the person or the timeout closed it; without, "sent" at once.
func Message(title, text string, seconds uint32, wait bool) (string, error) {
	id := windows.WTSGetActiveConsoleSessionId()
	if id == noSession {
		return "", errors.New("no session is at this PC's screen")
	}
	t, err := windows.UTF16FromString(title)
	if err != nil {
		return "", err
	}
	m, err := windows.UTF16FromString(text)
	if err != nil {
		return "", err
	}
	style := uintptr(windows.MB_OK | windows.MB_ICONINFORMATION | windows.MB_TOPMOST | windows.MB_SETFOREGROUND)
	var answer uint32
	var w uintptr
	if wait {
		w = 1
	}
	ok, _, err := sendMessage.Call(0, uintptr(id),
		uintptr(unsafe.Pointer(&t[0])), uintptr(2*(len(t)-1)), // lengths in bytes, without the NUL
		uintptr(unsafe.Pointer(&m[0])), uintptr(2*(len(m)-1)),
		style, uintptr(seconds), uintptr(unsafe.Pointer(&answer)), w)
	if ok == 0 {
		return "", err
	}
	if answer == idAsync {
		return "sent", nil
	}
	return "closed", nil
}
