package runs

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"
)

func TestANewPipeTakesUpARun(t *testing.T) {
	dir := t.TempDir()
	pipe(t, dir, "r1", "last")
	r := open(t, dir)
	end := wait(t, r, "r1")
	s := settled(t, r, "r1")
	if s.Exit != nil {
		t.Errorf("the command runs, and has an exit code: %+v", s)
	}
	endThem(t, s)
	if s := come(t, end); !s.Over || s.Exit == nil {
		t.Errorf("the command ended before the new pipe's eyes: %+v", s)
	}
}

// The command's input ends with its pipe. Only then it starts ping, and ends.
func TestANewPipeFindsWhatWasStartedWhileThereWasNone(t *testing.T) {
	dir := t.TempDir()
	pipe(t, dir, "r1", "orphan 0 last")
	time.Sleep(time.Second) // for the case where nothing but ping's parents are left; either must work
	r := open(t, dir)
	all := handles(t, settled(t, r, "r1"))
	if s, err := r.Stop(context.Background(), "r1"); err != nil || !s.Over {
		t.Fatalf("%+v, %v", s, err)
	}
	for _, h := range all {
		if !ended(h, soon) {
			t.Error("a program of the run still runs")
		}
	}
}

func TestARunThatEndedWhileThereWasNoPipeIsOver(t *testing.T) {
	dir := t.TempDir()
	s := pipe(t, dir, "r1", "last")
	all := handles(t, s)
	endThem(t, s)
	for _, h := range all {
		if !ended(h, soon) {
			t.Fatal("still runs")
		}
	}
	if s := come(t, wait(t, open(t, dir), "r1")); !s.Over || s.Exit != nil {
		t.Errorf("%+v", s)
	}
}

func TestARestartOfThePCEndsARun(t *testing.T) {
	dir := t.TempDir()
	s := pipe(t, dir, "r1", "last")
	defer endThem(t, s)
	rec, err := folder(dir).load("r1")
	if err != nil {
		t.Fatal(err)
	}
	if rec.Boot == 0 {
		t.Fatal("the PC's start has no time")
	}
	rec.Boot--
	if err := folder(dir).save("r1", rec); err != nil {
		t.Fatal(err)
	}
	if s := come(t, wait(t, open(t, dir), "r1")); !s.Over {
		t.Errorf("%+v", s)
	}
}

// What cannot be told is not told: neither "over" nor "unknown".
func TestARecordThatCannotBeRead(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(folder(dir).record("r1"), []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	s, err := open(t, dir).Wait(context.Background(), "r1", true)
	if err == nil || errors.Is(err, ErrUnknown) || s.Over {
		t.Errorf("%+v, %v", s, err)
	}
}
