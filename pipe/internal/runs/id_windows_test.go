package runs

import (
	"context"
	"errors"
	"os/exec"
	"testing"
)

func TestAnIDThatNamesNoRun(t *testing.T) {
	r := open(t, t.TempDir())
	for id, want := range map[string]error{"never-used": ErrUnknown, "": ErrID, "../x": ErrID, "A": ErrID} {
		if _, err := r.Wait(context.Background(), id, true); !errors.Is(err, want) {
			t.Errorf("wait %q: %v", id, err)
		}
		if _, err := r.Stop(context.Background(), id); !errors.Is(err, want) {
			t.Errorf("stop %q: %v", id, err)
		}
	}
	if _, err := r.Start(exec.Command("no such program"), "failed"); err == nil {
		t.Error("started nothing")
	}
	if _, err := r.Wait(context.Background(), "failed", true); !errors.Is(err, ErrUnknown) {
		t.Errorf("a run that did not start: %v", err)
	}
	if _, err := r.Detach(exec.Command("cmd", "/c", "echo hello"), "once"); err != nil {
		t.Fatal(err)
	}
	if s := come(t, wait(t, r, "once")); s.Tail != "hello\r\n" || s.Log == "" {
		t.Errorf("the output: %+v", s)
	}
	if _, err := r.Detach(exec.Command("cmd", "/c", "echo again"), "once"); err == nil {
		t.Error("an id was used twice")
	}
	if s := ask(t, r, "once"); s.Tail != "hello\r\n" {
		t.Errorf("a second use changed the first: %+v", s)
	}
}
