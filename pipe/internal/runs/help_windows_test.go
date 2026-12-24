package runs

import (
	"context"
	"slices"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/windows"
)

// soon is how long a test waits for what should come at once, before it gives up.
const soon = 2 * time.Minute

// open is a registry on dir. The runs it still follows end with the test.
func open(t *testing.T, dir string) *Registry {
	t.Helper()
	r, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		r.mu.Lock()
		var ids []string
		for id := range r.live {
			ids = append(ids, id)
		}
		r.mu.Unlock()
		for _, id := range ids {
			_, _ = r.Stop(context.Background(), id)
		}
	})
	return r
}

// ask is what Wait answers at once.
func ask(t *testing.T, r *Registry, id string) State {
	t.Helper()
	s, err := r.Wait(context.Background(), id, true)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// wait asks for the end of the run and hands the answer over when it comes.
func wait(t *testing.T, r *Registry, id string) <-chan State {
	answer := make(chan State, 1)
	go func() {
		s, err := r.Wait(context.Background(), id, false)
		if err != nil {
			t.Error(err)
		}
		answer <- s
	}()
	return answer
}

// come is the answer, which must come soon.
func come(t *testing.T, answer <-chan State) State {
	t.Helper()
	select {
	case s := <-answer:
		return s
	case <-time.After(soon):
		t.Fatal("no answer")
		return State{}
	}
}

// settled is the run's state once ping, the last program of every chain here, is in it.
func settled(t *testing.T, r *Registry, id string) State {
	t.Helper()
	for limit := time.Now().Add(soon); time.Now().Before(limit); time.Sleep(20 * time.Millisecond) {
		s := ask(t, r, id)
		if s.Over {
			t.Fatalf("over before ping came: %+v", s)
		}
		if hasPing(s) {
			return s
		}
	}
	t.Fatal("ping never came")
	return State{}
}

func hasPing(s State) bool {
	return slices.ContainsFunc(s.Programs, func(p Program) bool { return strings.EqualFold(p.Name, "ping.exe") })
}

// handles opens the programs of a state, to end them or to see that they ended.
func handles(t *testing.T, s State) []windows.Handle {
	t.Helper()
	var all []windows.Handle
	for _, p := range s.Programs {
		h, err := windows.OpenProcess(windows.SYNCHRONIZE|windows.PROCESS_TERMINATE, false, p.Pid)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = windows.CloseHandle(h) })
		all = append(all, h)
	}
	return all
}

func endThem(t *testing.T, s State) {
	t.Helper()
	for _, h := range handles(t, s) {
		_ = windows.TerminateProcess(h, 0)
	}
}

func ended(h windows.Handle, within time.Duration) bool {
	got, _ := windows.WaitForSingleObject(h, uint32(within.Milliseconds()))
	return got == windows.WAIT_OBJECT_0
}
