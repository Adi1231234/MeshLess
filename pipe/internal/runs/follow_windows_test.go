package runs

import (
	"context"
	"os/exec"
	"testing"
	"time"
)

// The ways a program can be left behind by the command that started it.
var leaves = map[string]func() *exec.Cmd{
	"start-process": func() *exec.Cmd {
		return exec.Command("powershell", "-NoProfile", "-Command",
			"Start-Process -WindowStyle Hidden ping '-n 600 127.0.0.1'")
	},
	"cmd-start": func() *exec.Cmd { return exec.Command("cmd", "/c", "start", "/b", "ping", "-n", "600", "127.0.0.1") },
	"detached":  func() *exec.Cmd { return as("start 0x8 last") },
	"orphan":    func() *exec.Cmd { return as("start 0 start 0 last") },
	"breakaway": func() *exec.Cmd { return as("start 0x01000000 last") },
	"mixed":     func() *exec.Cmd { return as("start 0x01000000 start 0x8 last") },
}

func TestARunLastsAsLongAsAnythingItsCommandStarted(t *testing.T) {
	r := open(t, t.TempDir())
	for id, command := range leaves {
		t.Run(id, func(t *testing.T) {
			cmd := command()
			run, err := r.Start(cmd, id)
			if err != nil {
				t.Fatal(err)
			}
			if err := cmd.Wait(); err != nil {
				t.Fatal(err)
			}
			run.Release()
			first, second := wait(t, r, id), wait(t, r, id)
			s := settled(t, r, id)
			if s.Exit == nil || *s.Exit != 0 {
				t.Errorf("the command's exit code is missing: %+v", s)
			}
			select {
			case s := <-first:
				t.Fatalf("over while ping runs: %+v", s)
			default:
			}
			endThem(t, s)
			for _, s := range []State{come(t, first), come(t, second), ask(t, r, id)} {
				if !s.Over || s.Exit == nil || *s.Exit != 0 || s.Programs != nil {
					t.Errorf("at the end: %+v", s)
				}
			}
		})
	}
}

// A program that broke away is outside the inner job, where breaking away again is refused, until
// the run has put it back.
func TestAProgramThatBrokeAwayCanBreakAnotherAway(t *testing.T) {
	r := open(t, t.TempDir())
	cmd := as("start 0x01000000 orphan 0x01000000 last")
	in, err := cmd.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.Detach(cmd, "r1"); err != nil {
		t.Fatal(err)
	}
	defer in.Close()
	for ask(t, r, "r1").Exit == nil { // the last event before it is told to go on
		time.Sleep(20 * time.Millisecond)
	}
	in.Close()
	endThem(t, settled(t, r, "r1"))
	come(t, wait(t, r, "r1"))
}

func TestStopEndsEverythingInTheRun(t *testing.T) {
	r := open(t, t.TempDir())
	if _, err := r.Detach(as("start 0x01000000 last"), "r1"); err != nil {
		t.Fatal(err)
	}
	all := handles(t, settled(t, r, "r1"))
	for range 2 { // the second finds it over
		if s, err := r.Stop(context.Background(), "r1"); err != nil || !s.Over {
			t.Fatalf("%+v, %v", s, err)
		}
	}
	for _, h := range all {
		if !ended(h, soon) {
			t.Error("a program of the run still runs")
		}
	}
}

// A call that is cut before its command ended ends the run, as it ends any command.
func TestKillEndsTheRunUnlessItWasReleased(t *testing.T) {
	r := open(t, t.TempDir())
	for id, release := range map[string]bool{"cut": false, "released": true} {
		cmd := as("last")
		run, err := r.Start(cmd, id)
		if err != nil {
			t.Fatal(err)
		}
		all := handles(t, settled(t, r, id))
		if release {
			run.Release()
		}
		run.Kill()
		if release {
			if s := ask(t, r, id); s.Over {
				t.Error("ended after it was let go")
			}
			endThem(t, settled(t, r, id))
		}
		for _, h := range all {
			if !ended(h, soon) {
				t.Errorf("%s: a program still runs", id)
			}
		}
		_ = cmd.Wait()
	}
}
