package input

import "golang.org/x/sys/windows"

// The user32 calls neither golang.org/x/sys/windows nor lxn/win wraps.
var (
	user32              = windows.NewLazySystemDLL("user32.dll")
	procMapVirtualKey   = user32.NewProc("MapVirtualKeyW")
	procLockWorkStation = user32.NewProc("LockWorkStation")
)

const (
	mapVKToScan   = 0 // MAPVK_VK_TO_VSC
	mapScanToVKEx = 3 // MAPVK_VSC_TO_VK_EX: left and right modifiers apart
)

// lockWorkStation locks the PC as Win+L does. It works from the input desktop of the signed-in
// session, where the helper runs; on the sign-in screen there is nothing to lock.
func lockWorkStation() {
	_, _, _ = procLockWorkStation.Call()
}
