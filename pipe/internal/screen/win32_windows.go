package screen

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

// The user32 calls golang.org/x/sys/windows does not wrap.
var (
	user32                        = windows.NewLazySystemDLL("user32.dll")
	procOpenWindowStation         = user32.NewProc("OpenWindowStationW")
	procSetProcessWindowStation   = user32.NewProc("SetProcessWindowStation")
	procOpenInputDesktop          = user32.NewProc("OpenInputDesktop")
	procSetThreadDesktop          = user32.NewProc("SetThreadDesktop")
	procCloseDesktop              = user32.NewProc("CloseDesktop")
	procGetUserObjectInformation  = user32.NewProc("GetUserObjectInformationW")
	procGetSystemMetrics          = user32.NewProc("GetSystemMetrics")
	procSetProcessDpiAwarenessCtx = user32.NewProc("SetProcessDpiAwarenessContext")
	procSendInput                 = user32.NewProc("SendInput")
	procMapVirtualKey             = user32.NewProc("MapVirtualKeyW")
	procLockWorkStation           = user32.NewProc("LockWorkStation")
)

const (
	genericAll             = 0x10000000
	uoiName                = 2
	perMonitorAwareV2      = ^uintptr(3) // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 (-4)
	smCxScreen, smCyScreen = 0, 1
	mapVKToScan            = 0 // MAPVK_VK_TO_VSC
	mapScanToVKEx          = 3 // MAPVK_VSC_TO_VK_EX: left and right modifiers apart
)

// joinInteractiveStation moves this process to WinSta0, the window station with the screen,
// keyboard and mouse, and makes it see the real pixel size of the screen.
func joinInteractiveStation() error {
	name, _ := windows.UTF16PtrFromString("WinSta0")
	station, _, err := procOpenWindowStation.Call(uintptr(unsafe.Pointer(name)), 0, genericAll)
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
	w, _, _ := procGetSystemMetrics.Call(smCxScreen)
	h, _, _ := procGetSystemMetrics.Call(smCyScreen)
	return int(w), int(h)
}

// lockWorkStation locks the PC as Win+L does. It works from the input desktop of the signed-in
// session, where the helper runs; on the sign-in screen there is nothing to lock.
func lockWorkStation() {
	_, _, _ = procLockWorkStation.Call()
}

func objectName(handle uintptr) string {
	var buf [256]uint16
	var needed uint32
	_, _, _ = procGetUserObjectInformation.Call(handle, uoiName, uintptr(unsafe.Pointer(&buf[0])),
		uintptr(len(buf)*2), uintptr(unsafe.Pointer(&needed)))
	return windows.UTF16ToString(buf[:])
}
