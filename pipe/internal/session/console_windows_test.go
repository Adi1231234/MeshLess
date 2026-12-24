package session

import (
	"bufio"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"testing"

	"golang.org/x/sys/windows"
)

func needSystem(t *testing.T) {
	if !strings.HasPrefix(whereIAm(), "S-1-5-18 ") {
		t.Skip("needs SYSTEM: run by TestAsSystem")
	}
}

// The helper must be SYSTEM, to see the sign-in and UAC screens, and in the session at the
// screen, not in the service's; its two streams are the viewer's, and closing them ends it.
func TestSystemScreenHelperRunsAtTheScreen(t *testing.T) {
	needSystem(t)
	s, err := StartScreen()
	if err != nil {
		t.Fatal(err)
	}
	r := bufio.NewReader(s)
	where, err := r.ReadString('\n')
	console := windows.WTSGetActiveConsoleSessionId()
	if want := fmt.Sprintf("S-1-5-18 in session %d\n", console); console == 0 || where != want {
		t.Errorf("the helper is %q, %v, want %q", where, err, want)
	}
	if _, err := s.Write([]byte("a key\n")); err != nil {
		t.Error(err)
	}
	if got, err := r.ReadString('\n'); got != "a key\n" {
		t.Errorf("got %q back, %v", got, err)
	}
	if err := s.Close(); err != nil {
		t.Errorf("the helper did not end well: %v", err)
	}
}

// A command run as the person has their account, session, environment and home folder.
func TestSystemCommandRunsAsThePersonAtTheScreen(t *testing.T) {
	needSystem(t)
	name, err := SignedIn()
	if err != nil || name == "" {
		t.Fatalf("signed in: %q, %v", name, err)
	}
	cmd := exec.Command("cmd", "/c", `whoami & echo %USERDOMAIN%\%USERNAME%& echo %USERPROFILE%& cd`)
	release, err := AsUser(cmd)
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	out, err := cmd.CombinedOutput()
	got := strings.Fields(string(out))
	if err != nil || len(got) != 4 {
		t.Fatalf("%q, %v", out, err)
	}
	if !strings.EqualFold(got[0], name) || !strings.EqualFold(got[1], name) {
		t.Errorf("ran as %s with the environment of %s, signed in is %s", got[0], got[1], name)
	}
	if got[2] != got[3] || strings.EqualFold(got[2], os.Getenv("USERPROFILE")) {
		t.Errorf("ran in %s, the person's home is %s", got[3], got[2])
	}
}
