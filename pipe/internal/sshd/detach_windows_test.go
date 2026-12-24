package sshd

import (
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"io"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
	"github.com/Adi1231234/MeshLess/pipe/internal/runs"
)

func TestADetachedCommandGoesOnWithoutItsConnection(t *testing.T) {
	reports := make(chan int, 1)
	server, dial := followed(t, func(_ string, d event.Detail) { reports <- d["exit"].(int) })
	client := dial()
	out, err := asRun(t, client, "d1", true).Output(`echo hello & ` + forever)
	if err != nil {
		t.Fatal(err)
	}
	client.Close()
	if s := stands(t, server, "d1"); s.Over || s.Log != strings.TrimSpace(string(out)) {
		t.Fatalf("%q, %+v", out, s)
	}
	if out, err := asRun(t, dial(), "d1", true).CombinedOutput("echo twice"); exitOf(err) != 127 || !bytes.Contains(out, []byte("used already")) && !bytes.Contains(out, []byte("exists")) {
		t.Errorf("the same id again: %q, %v", out, err)
	}
	s, err := server.runs.Stop(context.Background(), "d1")
	if err != nil || !s.Over || !strings.HasPrefix(s.Tail, "hello") {
		t.Fatalf("%+v, %v", s, err)
	}
	select {
	case code := <-reports:
		if s.Exit == nil || uint32(code) != *s.Exit {
			t.Errorf("reported exit %d of %+v", code, s)
		}
	case <-time.After(time.Minute):
		t.Error("its end was not reported")
	}
}

func TestADetachedCommandHasAllItsInput(t *testing.T) {
	server, dial := followed(t, nil)
	input := strings.Repeat("0123456789abcd\r\n", 1<<16)
	client := dial()
	session := asRun(t, client, "d1", true)
	session.Stdin = strings.NewReader(input)
	if _, err := session.Output(`ping -n 3 127.0.0.1 >nul & findstr "^"`); err != nil {
		t.Fatal(err)
	}
	client.Close()
	s, err := server.runs.Wait(context.Background(), "d1", false)
	if err != nil || s.Exit == nil || *s.Exit != 0 {
		t.Fatalf("%+v, %v", s, err)
	}
	if got, err := os.ReadFile(s.Log); err != nil || string(got) != input {
		t.Fatalf("%d bytes of %d came through, %v", len(got), len(input), err)
	}
}

// Half of a script must not run because the connection was lost.
func TestAConnectionLostBeforeTheInputEndedStartsNothing(t *testing.T) {
	server, dial := followed(t, nil)
	client := dial()
	session := asRun(t, client, "d1", true)
	stdin, _ := session.StdinPipe()
	if err := session.Start("more"); err != nil {
		t.Fatal(err)
	}
	if _, err := io.WriteString(stdin, "half"); err != nil {
		t.Fatal(err)
	}
	client.Close()
	time.Sleep(2 * time.Second) // it would have started by now
	if s, err := server.runs.Wait(context.Background(), "d1", true); !errors.Is(err, runs.ErrUnknown) {
		t.Fatalf("it ran: %+v, %v", s, err)
	}
}

func TestADetachedCommandNeedsAnID(t *testing.T) {
	_, dial := followed(t, nil)
	for _, id := range []string{"", "../x"} {
		out, err := asRun(t, dial(), id, true).CombinedOutput("echo hello")
		if exitOf(err) != 127 || !strings.Contains(string(out), "a run id is") {
			t.Errorf("%q: %q, %v", id, out, err)
		}
	}
}

func TestHeldKeepsTheMostInput(t *testing.T) {
	input := make([]byte, inputMost)
	_, _ = rand.Read(input)
	f, err := held(input)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if got, err := io.ReadAll(f); err != nil || !bytes.Equal(got, input) {
		t.Fatalf("%d bytes, %v", len(got), err)
	}
}
