package screen

import (
	"os"
	"runtime"
	"testing"
	"time"

	"golang.org/x/sys/windows"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/layout"
)

// init keeps the main thread for the main goroutine, as the helper does (RunHelper): a goroutine
// that ends locked to the main thread wedges it instead of ending it.
func init() { runtime.LockOSThread() }

// TestMonitorChangesCloseDesktops checks that a change of the monitors, which starts the
// captures again on new threads, leaves no desktop handle of the old threads open.
func TestMonitorChangesCloseDesktops(t *testing.T) {
	skip := t.Skip
	if os.Getenv("CI") != "" { // it has a desktop, and nobody would see a skip there
		skip = t.Fatal
	}
	h, _, _ := procOpenInputDesktop.Call(0, 0, windows.GENERIC_ALL)
	if h == 0 {
		skip("no desktop to capture here")
	}
	_, _, _ = procCloseDesktop.Call(h)
	l := layout.Current()
	if l == nil {
		skip("no monitors here")
	}
	shots := make(chan shot, len(l))
	capture := func() { // one look at each monitor, then the monitors change
		asks, stop := watchOutputs(l, shots)
		for _, ask := range asks {
			ask <- true
		}
		for range asks {
			<-shots
		}
		stop()
	}
	before := desktopHandles(t)
	const changes = 5
	for range changes {
		capture()
	}
	// Each old thread had a desktop handle, closed once the thread has ended.
	for end := time.Now().Add(5 * time.Second); desktopHandles(t) > before && time.Now().Before(end); {
		time.Sleep(10 * time.Millisecond)
	}
	if n := desktopHandles(t); n != before {
		t.Fatalf("%d desktop handles after %d changes of %d monitors, %d before", n, changes, len(l), before)
	}
}
