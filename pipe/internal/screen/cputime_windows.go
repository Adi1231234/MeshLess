package screen

import (
	"time"

	"golang.org/x/sys/windows"
)

// processCPU is the CPU time this process has used so far, in user and kernel mode (the
// latter includes Desktop Duplication's copies).
func processCPU() time.Duration {
	var created, exited, kernel, user windows.Filetime
	if windows.GetProcessTimes(windows.CurrentProcess(), &created, &exited, &kernel, &user) != nil {
		return 0 // then only maxRate paces
	}
	return (ticks(kernel) + ticks(user)) * 100
}

// ticks is a FILETIME read as a count of 100-nanosecond intervals.
func ticks(t windows.Filetime) time.Duration {
	return time.Duration(t.HighDateTime)<<32 | time.Duration(t.LowDateTime)
}
