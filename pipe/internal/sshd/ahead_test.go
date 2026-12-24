package sshd

import (
	"io"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
)

// startAhead starts `sort`, which reads its input to the end, as a program that waits for its
// command (aheadEnv when told), and sends the line that prepares it.
func startAhead(t *testing.T, told bool) (*ssh.Session, io.WriteCloser, <-chan event.Detail) {
	t.Helper()
	reports := make(chan event.Detail, 9)
	client := connectReporting(t, func(_ string, d event.Detail) { reports <- d })
	session, err := client.NewSession()
	if err != nil {
		t.Fatal(err)
	}
	if told {
		if err := session.Setenv(aheadEnv, "1"); err != nil {
			t.Fatal(err)
		}
	}
	stdin, _ := session.StdinPipe()
	if err := session.Start("sort"); err != nil {
		t.Fatal(err)
	}
	send(t, stdin, "prepare\n")
	return session, stdin, reports
}

func send(t *testing.T, to io.Writer, line string) {
	t.Helper()
	if _, err := io.WriteString(to, line); err != nil {
		t.Fatal(err)
	}
}

func reported(t *testing.T, reports <-chan event.Detail) event.Detail {
	t.Helper()
	select {
	case d := <-reports:
		return d
	case <-time.After(10 * time.Second):
		t.Fatal("nothing was reported")
		return nil
	}
}

func TestACommandIsTimedFromWhenItCame(t *testing.T) {
	session, stdin, reports := startAhead(t, true)
	time.Sleep(1500 * time.Millisecond)
	send(t, stdin, "command\n")
	_ = stdin.Close()
	if err := session.Wait(); err != nil {
		t.Fatal(err)
	}
	if d := reported(t, reports); d["exit"] != 0 || d["seconds"].(float64) > 1 {
		t.Fatalf("reported %v", d)
	}
}

func TestACommandGivenUpOnIsTimedFromWhenItCame(t *testing.T) {
	session, stdin, reports := startAhead(t, true)
	time.Sleep(1500 * time.Millisecond)
	send(t, stdin, "command\n")
	time.Sleep(500 * time.Millisecond)
	_ = session.Close()
	if d := reported(t, reports); d["exit"] == 0 || d["seconds"].(float64) < 0.4 || d["seconds"].(float64) > 1.4 {
		t.Fatalf("reported %v", d)
	}
}

func TestAProgramStartedAheadThatGotNoCommandIsNotReported(t *testing.T) {
	for name, end := range map[string]func(*ssh.Session, io.Closer){
		"its input ended": func(s *ssh.Session, stdin io.Closer) { _ = stdin.Close(); _ = s.Wait() },
		"it was closed":   func(s *ssh.Session, _ io.Closer) { _ = s.Close() },
	} {
		t.Run(name, func(t *testing.T) {
			session, stdin, reports := startAhead(t, true)
			end(session, stdin)
			select {
			case d := <-reports:
				t.Fatalf("reported %v", d)
			case <-time.After(2 * time.Second):
			}
		})
	}
}

// A client that starts nothing ahead (any SSH client, an older MCP) has its command timed from
// its start, whatever it sends.
func TestAnyOtherCommandIsTimedFromItsStart(t *testing.T) {
	session, stdin, reports := startAhead(t, false)
	time.Sleep(time.Second)
	_ = stdin.Close()
	_ = session.Wait()
	if d := reported(t, reports); d["seconds"].(float64) < 0.9 {
		t.Fatalf("reported %v", d)
	}
}

// One that got its command but could not run it (the screen went to another session) says so.
func TestAProgramStartedAheadThatDidNotRunItsCommandIsNotReported(t *testing.T) {
	c := startClock(nil, true)
	c.saw([]byte("prepare\ncommand\n"))
	if d := c.ran(notRun, runAs{user: true}); d != nil {
		t.Fatalf("reported %v", d)
	}
	if d := c.ran(1, runAs{user: true}); d["exit"] != 1 || d["as_user"] != true {
		t.Fatalf("reported %v", d)
	}
}
