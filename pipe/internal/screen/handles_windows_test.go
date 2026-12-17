package screen

import (
	"errors"
	"testing"
	"unsafe"

	"golang.org/x/sys/windows"
)

const uoiType = 3 // UOI_TYPE

// handleEntry is PROCESS_HANDLE_TABLE_ENTRY_INFO.
type handleEntry struct {
	value                          windows.Handle
	handleCount, pointerCount      uintptr
	access, typeIndex, attrs, rsvd uint32
}

// desktopHandles counts the desktop handles this process has open.
func desktopHandles(t *testing.T) int {
	buf := make([]byte, 64<<10)
	for {
		var n uint32
		err := windows.NtQueryInformationProcess(windows.CurrentProcess(), windows.ProcessHandleInformation,
			unsafe.Pointer(&buf[0]), uint32(len(buf)), &n)
		if errors.Is(err, windows.STATUS_INFO_LENGTH_MISMATCH) {
			buf = make([]byte, n+4096)
			continue
		}
		if err != nil {
			t.Fatal(err)
		}
		break
	}
	count := *(*uintptr)(unsafe.Pointer(&buf[0]))
	entries := unsafe.Slice((*handleEntry)(unsafe.Pointer(&buf[2*unsafe.Sizeof(count)])), count)
	desktops := 0
	for _, e := range entries {
		var name [32]uint16
		var needed uint32
		ok, _, _ := procGetUserObjectInformation.Call(uintptr(e.value), uoiType,
			uintptr(unsafe.Pointer(&name[0])), uintptr(len(name)*2), uintptr(unsafe.Pointer(&needed)))
		if ok != 0 && windows.UTF16ToString(name[:]) == "Desktop" {
			desktops++
		}
	}
	return desktops
}
