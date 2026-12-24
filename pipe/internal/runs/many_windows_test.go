package runs

import (
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var handleCount = windows.NewLazySystemDLL("kernel32.dll").NewProc("GetProcessHandleCount")

// held is how many handles and goroutines this program has.
func held(t *testing.T) (int, int) {
	t.Helper()
	runtime.GC() // closes what the finished exec.Cmds held
	var n uint32
	if ok, _, err := handleCount.Call(uintptr(windows.CurrentProcess()), uintptr(unsafe.Pointer(&n))); ok == 0 {
		t.Fatal(err)
	}
	return int(n), runtime.NumGoroutine()
}

// Over many short runs none is said to run still after its command ended and left nothing, and
// nothing of them stays in this program.
func TestManyRunsLeaveNothingBehind(t *testing.T) {
	r := open(t, t.TempDir())
	one := func(i int) {
		id := fmt.Sprint("r", i)
		cmd := exec.Command("cmd", "/c", "exit 3")
		run, err := r.Start(cmd, id)
		if err != nil {
			t.Fatal(err)
		}
		_ = cmd.Wait()
		run.Release()
		if s := ask(t, r, id); !s.Over || s.Exit == nil || *s.Exit != 3 {
			t.Fatalf("%s: %+v", id, s)
		}
	}
	const warm, many = 5, 60
	for i := range warm {
		one(i)
	}
	handles, goroutines := held(t)
	for i := range many {
		one(warm + i)
	}
	for limit := time.Now().Add(soon); ; time.Sleep(50 * time.Millisecond) { // the last ones may be on their way out
		h, g := held(t)
		if h-handles < many/2 && g-goroutines < many/10 {
			break
		}
		if time.Now().After(limit) {
			t.Fatalf("handles %d, then %d; goroutines %d, then %d", handles, h, goroutines, g)
		}
	}
	if len(r.live)+len(r.byKey) != 0 {
		t.Errorf("still followed: %d", len(r.live))
	}
}

func TestOldRecordsAndLogsGo(t *testing.T) {
	f := folder(t.TempDir())
	now := time.Now()
	long, short := now.Add(-2*keep), now.Add(-keep/2)
	for id, ended := range map[string]*time.Time{"old": &long, "new": &short, "runs": nil} {
		if err := f.save(id, record{Ended: ended}); err != nil {
			t.Fatal(err)
		}
	}
	for _, id := range []string{"old", "new", "runs", "lone"} {
		if err := os.WriteFile(f.log(id), nil, 0o600); err != nil {
			t.Fatal(err)
		}
		_ = os.Chtimes(f.log(id), long, long)
		_ = os.Chtimes(f.record(id), long, long)
	}
	f.removeOld(now)
	for path, want := range map[string]bool{
		f.log("old"): false, f.record("old"): false, f.log("lone"): false,
		f.log("new"): true, f.record("new"): true, f.log("runs"): true, f.record("runs"): true,
	} {
		if _, err := os.Stat(path); (err == nil) != want {
			t.Errorf("%s stays: %v, want %v", path, err == nil, want)
		}
	}
}
