package control

import (
	"errors"
	"log"
	"time"

	"golang.org/x/sys/windows"
)

var (
	powrprof            = windows.NewLazySystemDLL("powrprof.dll")
	isPwrSuspendAllowed = powrprof.NewProc("IsPwrSuspendAllowed")
	setSuspendState     = powrprof.NewProc("SetSuspendState")
)

// plannedOther is the reason the event log records: planned, other (SHTDN_REASON_FLAG_PLANNED).
const plannedOther = 0x80000000

// shutDown asks Windows to restart or shut down in seconds, closing programs without asking.
// Windows shows the person why meanwhile.
func shutDown(restart bool) error {
	if err := allowShutdown(); err != nil {
		return err
	}
	why, err := windows.UTF16PtrFromString("Asked for through MeshLess.")
	if err != nil {
		return err
	}
	return windows.InitiateSystemShutdownEx(nil, why, seconds, true, restart, plannedOther)
}

// sleep puts the PC to sleep (not hibernation) a second from now, once the answer went out:
// SetSuspendState returns only when the PC wakes.
func sleep() error {
	if err := setSuspendState.Find(); err != nil {
		return err
	}
	if err := isPwrSuspendAllowed.Find(); err != nil {
		return err
	}
	if allowed, _, _ := isPwrSuspendAllowed.Call(); byte(allowed) == 0 { // a BOOLEAN: one byte
		return errors.New("this PC cannot sleep: powercfg /a tells why")
	}
	if err := allowShutdown(); err != nil {
		return err
	}
	time.AfterFunc(time.Second, func() {
		if ok, _, err := setSuspendState.Call(0, 0, 0); ok == 0 {
			log.Printf("control: sleep: %v", err)
		}
	})
	return nil
}

// allowShutdown enables SeShutdownPrivilege, which SYSTEM holds but does not enable by default.
func allowShutdown() error {
	var token windows.Token
	access := uint32(windows.TOKEN_ADJUST_PRIVILEGES | windows.TOKEN_QUERY)
	if err := windows.OpenProcessToken(windows.CurrentProcess(), access, &token); err != nil {
		return err
	}
	defer token.Close()
	var luid windows.LUID
	if err := windows.LookupPrivilegeValue(nil, windows.StringToUTF16Ptr("SeShutdownPrivilege"), &luid); err != nil {
		return err
	}
	privileges := windows.Tokenprivileges{PrivilegeCount: 1}
	privileges.Privileges[0] = windows.LUIDAndAttributes{Luid: luid, Attributes: windows.SE_PRIVILEGE_ENABLED}
	return windows.AdjustTokenPrivileges(token, false, &privileges, 0, nil, nil)
}
