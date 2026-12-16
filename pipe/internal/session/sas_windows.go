package session

import "golang.org/x/sys/windows"

var procSendSAS = windows.NewLazySystemDLL("sas.dll").NewProc("SendSAS")

// sendSAS presses Ctrl+Alt+Del. Windows takes it only from a service running as SYSTEM, and
// only when the SoftwareSASGeneration policy allows services (the installer sets it).
func sendSAS() {
	if err := procSendSAS.Find(); err != nil {
		return
	}
	_, _, _ = procSendSAS.Call(0) // AsUser = FALSE: on behalf of the service
}
