package sshd

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// later is a command line that writes a file after about 2 s, unless it is ended first.
func later(path string) string {
	return `cmd /c "ping -n 3 127.0.0.1 >nul & echo late > ` + path + `"`
}

func exists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

// A channel closed while its command runs ends the command and every program it started.
func TestAClosedChannelEndsTheCommandAndWhatItStarted(t *testing.T) {
	dir := t.TempDir()
	own, started := filepath.Join(dir, "own"), filepath.Join(dir, "started")
	session, _ := connect(t).NewSession()
	if err := session.Start(`start "" /b ` + later(started) + ` >nul 2>nul & ` + later(own)); err != nil {
		t.Fatal(err)
	}
	time.Sleep(500 * time.Millisecond)
	session.Close()
	time.Sleep(4 * time.Second)
	if exists(own) || exists(started) {
		t.Fatalf("still ran: command %v, what it started %v", exists(own), exists(started))
	}
}

// What a command that ended left running goes on after its channel closes.
func TestWhatAnEndedCommandStartedGoesOn(t *testing.T) {
	path := filepath.Join(t.TempDir(), "started")
	session, _ := connect(t).NewSession()
	out, err := session.Output(`start "" /b ` + later(path) + ` >nul 2>nul & echo done`)
	session.Close()
	if err != nil || !strings.Contains(string(out), "done") {
		t.Fatalf("%q, %v", out, err)
	}
	time.Sleep(4 * time.Second)
	if !exists(path) {
		t.Fatal("what the command started was ended with it")
	}
}

// The client's EOF closes the command's input only: the command goes on to its end.
func TestEOFDoesNotEndTheCommand(t *testing.T) {
	session, _ := connect(t).NewSession()
	session.Stdin = strings.NewReader("")
	out, err := session.Output(`ping -n 2 127.0.0.1 >nul & echo done`)
	if err != nil || !strings.Contains(string(out), "done") {
		t.Fatalf("%q, %v", out, err)
	}
}
