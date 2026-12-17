package screen

import (
	"unsafe"

	"github.com/lxn/win"
	"golang.org/x/sys/windows"
)

// The user32 calls neither golang.org/x/sys/windows nor lxn/win wraps.
var (
	user32                        = windows.NewLazySystemDLL("user32.dll")
	procOpenWindowStation         = user32.NewProc("OpenWindowStationW")
	procSetProcessWindowStation   = user32.NewProc("SetProcessWindowStation")
	procOpenInputDesktop          = user32.NewProc("OpenInputDesktop")
	procOpenDesktop               = user32.NewProc("OpenDesktopW")
	procSetThreadDesktop          = user32.NewProc("SetThreadDesktop")
	procCloseDesktop              = user32.NewProc("CloseDesktop")
	procGetUserObjectInformation  = user32.NewProc("GetUserObjectInformationW")
	procSetProcessDpiAwarenessCtx = user32.NewProc("SetProcessDpiAwarenessContext")
)

const (
	uoiName           = 2           // UOI_NAME
	perMonitorAwareV2 = ^uintptr(3) // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 (-4)
)

// joinInteractiveStation moves this process to WinSta0, the window station with the screen,
// keyboard and mouse, and makes it see the real pixel size of the screen.
func joinInteractiveStation() error {
	name, _ := windows.UTF16PtrFromString("WinSta0")
	station, _, err := procOpenWindowStation.Call(uintptr(unsafe.Pointer(name)), 0, windows.GENERIC_ALL)
	if station == 0 {
		return err
	}
	if ok, _, err := procSetProcessWindowStation.Call(station); ok == 0 {
		return err
	}
	_, _, _ = procSetProcessDpiAwarenessCtx.Call(perMonitorAwareV2)
	return nil
}

func screenSize() (int, int) {
	return int(win.GetSystemMetrics(win.SM_CXSCREEN)), int(win.GetSystemMetrics(win.SM_CYSCREEN))
}

func objectName(handle uintptr) string {
	var buf [256]uint16
	var needed uint32
	_, _, _ = procGetUserObjectInformation.Call(handle, uoiName, uintptr(unsafe.Pointer(&buf[0])),
		uintptr(len(buf)*2), uintptr(unsafe.Pointer(&needed)))
	return windows.UTF16ToString(buf[:])
}
