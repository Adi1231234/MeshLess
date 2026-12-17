package sshd

import (
	"bytes"
	"io"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// A command's last output that waits in its pipe while the client is slow to take it (a slow
// link: the client's window is full) reaches the client, however long it takes.
func TestASlowClientGetsAllTheOutput(t *testing.T) {
	want := bytes.Repeat([]byte("0123456789abcdef"), (2<<20+1024)/16) // the client's window, and a little
	path := filepath.Join(t.TempDir(), "out.txt")
	if err := os.WriteFile(path, want, 0o600); err != nil {
		t.Fatal(err)
	}
	session, _ := connect(t).NewSession()
	out, _ := session.StdoutPipe()
	if err := session.Start("type " + path); err != nil {
		t.Fatal(err)
	}
	time.Sleep(linger + time.Second) // reading nothing meanwhile
	got, _ := io.ReadAll(out)
	if err := session.Wait(); err != nil || len(got) != len(want) {
		t.Fatalf("got %d bytes of %d, %v", len(got), len(want), err)
	}
}

// A program the command leaves running with its output open, silent or not, holds the
// command up for about linger, not for its whole life.
func TestAProgramLeftRunningDoesNotHoldTheCommand(t *testing.T) {
	for name, command := range map[string]string{
		"silent": `start /b cmd /c "ping -n 15 127.0.0.1 >nul" & echo done`,
		"chatty": `start /b ping -n 15 127.0.0.1 & echo done`,
	} {
		t.Run(name, func(t *testing.T) {
			session, _ := connect(t).NewSession()
			began := time.Now()
			out, err := session.Output(command)
			if took := time.Since(began); took > linger+3*time.Second || !bytes.Contains(out, []byte("done")) {
				t.Fatalf("took %v, %q, %v", took, out, err)
			}
		})
	}
}
