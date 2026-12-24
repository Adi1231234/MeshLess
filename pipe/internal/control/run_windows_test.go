package control

import (
	"bytes"
	"context"
	"os/exec"
	"runtime"
	"testing"
	"time"

	"github.com/sourcegraph/jsonrpc2"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
	"github.com/Adi1231234/MeshLess/pipe/internal/runs"
)

// following is a control channel on a registry with one run, "r1", that does not end by itself.
func following(t *testing.T) (*runs.Registry, *jsonrpc2.Conn) {
	t.Helper()
	r, err := runs.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.Detach(exec.Command("ping", "-n", "600", "127.0.0.1"), "r1"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = r.Stop(context.Background(), "r1") })
	return r, dialWith(t, func(string, event.Detail) {}, r)
}

func TestARunIsAskedAboutAndStopped(t *testing.T) {
	_, c := following(t)
	var s runs.State
	if code, err := call(t, c, "run.wait", runParams{ID: "r1", Now: true}, &s); code != -1 {
		t.Fatal(err)
	}
	if s.Over || len(s.Programs) == 0 || s.Log == "" {
		t.Fatalf("a run that goes on: %+v", s)
	}
	waits := make(chan runs.State, 2)
	for range 2 {
		go func() {
			var s runs.State
			if err := c.Call(context.Background(), "run.wait", runParams{ID: "r1"}, &s); err != nil {
				t.Error(err)
			}
			waits <- s
		}()
	}
	if code, err := call(t, c, "run.stop", runParams{ID: "r1"}, &s); code != -1 || !s.Over {
		t.Fatalf("stopped: %+v, %v", s, err)
	}
	for range 2 {
		if s := <-waits; !s.Over {
			t.Errorf("a wait answered %+v", s)
		}
	}
}

func TestRunsThatCannotBeAskedAbout(t *testing.T) {
	_, c := following(t)
	none := dial(t) // with no registry
	for _, method := range []string{"run.wait", "run.stop"} {
		if code, _ := call(t, c, method, runParams{ID: "r2"}, nil); code != codeUnknown {
			t.Errorf("%s of an unknown run: code %d", method, code)
		}
		if code, _ := call(t, c, method, runParams{ID: "../r1"}, nil); code != jsonrpc2.CodeInvalidParams {
			t.Errorf("%s of a bad id: code %d", method, code)
		}
		if code, _ := call(t, none, method, runParams{ID: "r1"}, nil); code != codeFailed {
			t.Errorf("%s where runs are off: code %d", method, code)
		}
	}
}

// A client that is gone must not leave its question behind.
func TestAWaitEndsWithItsChannel(t *testing.T) {
	_, c := following(t)
	go func() { _ = c.Call(context.Background(), "run.wait", runParams{ID: "r1"}, nil) }()
	untilWaiting(t, true)
	c.Close()
	untilWaiting(t, false)
}

// untilWaiting returns once a question about a run is held open, or none is.
func untilWaiting(t *testing.T, want bool) {
	t.Helper()
	stacks := make([]byte, 1<<20)
	for limit := time.Now().Add(time.Minute); time.Now().Before(limit); time.Sleep(20 * time.Millisecond) {
		held := bytes.Contains(stacks[:runtime.Stack(stacks, true)], []byte("runs.(*Registry).Wait("))
		if held == want {
			return
		}
	}
	t.Fatalf("a question held open: want %v", want)
}
