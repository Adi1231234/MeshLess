package layout

import (
	"image"
	"sync"
	"unsafe"

	"github.com/lxn/win"
	"golang.org/x/sys/windows"
)

var (
	user32                  = windows.NewLazySystemDLL("user32.dll")
	procEnumDisplayMonitors = user32.NewProc("EnumDisplayMonitors")
	procGetMonitorInfo      = user32.NewProc("GetMonitorInfoW")
	// Windows has room for a limited number of callbacks, so there is one for every call.
	onMonitor = windows.NewCallback(addMonitor)
	// listing is the list addMonitor fills, one call of Current at a time.
	listing sync.Mutex
	listed  []found
)

// monitorInfoEx is MONITORINFOEXW: lxn/win has only MONITORINFO, without the monitor's name.
type monitorInfoEx struct {
	win.MONITORINFO
	device [32]uint16
}

// Current lists the monitors showing the desktop, or returns nil if Windows lists none (the
// caller keeps what it had). The process must be per-monitor DPI aware for real pixels.
func Current() Layout {
	listing.Lock()
	defer listing.Unlock()
	listed = nil
	_, _, _ = procEnumDisplayMonitors.Call(0, 0, onMonitor, 0)
	if len(listed) == 0 {
		return nil
	}
	return build(listed)
}

// addMonitor is EnumDisplayMonitors' callback, run before EnumDisplayMonitors returns: it adds
// the monitor to listed.
func addMonitor(monitor, _ uintptr, _ *win.RECT, _ uintptr) uintptr {
	info := monitorInfoEx{MONITORINFO: win.MONITORINFO{CbSize: uint32(unsafe.Sizeof(monitorInfoEx{}))}}
	if ok, _, _ := procGetMonitorInfo.Call(monitor, uintptr(unsafe.Pointer(&info))); ok != 0 {
		r := info.RcMonitor
		listed = append(listed, found{name: windows.UTF16ToString(info.device[:]),
			rect:    image.Rect(int(r.Left), int(r.Top), int(r.Right), int(r.Bottom)),
			primary: info.DwFlags&win.MONITORINFOF_PRIMARY != 0})
	}
	return 1 // go on
}
