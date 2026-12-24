package sshd

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"testing"

	"golang.org/x/crypto/ssh"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
	"github.com/Adi1231234/MeshLess/pipe/internal/runs"
)

const forever = "ping -n 600 127.0.0.1 >nul"

// followed is a server and a way to connect to it, more than once.
func followed(t *testing.T, report event.Report) (server *Server, dial func() *ssh.Client) {
	t.Helper()
	if report == nil {
		report = func(string, event.Detail) {}
	}
	_, private, _ := ed25519.GenerateKey(rand.Reader)
	signer, _ := ssh.NewSignerFromKey(private)
	server, err := newServer(t, string(ssh.MarshalAuthorizedKey(signer.PublicKey())))
	if err != nil {
		t.Fatal(err)
	}
	return server, func() *ssh.Client {
		t.Helper()
		client, err := signInReporting(t, server, signer, report)
		if err != nil {
			t.Fatal(err)
		}
		return client
	}
}

func asRun(t *testing.T, client *ssh.Client, id string, detached bool) *ssh.Session {
	t.Helper()
	session, err := client.NewSession()
	if err != nil {
		t.Fatal(err)
	}
	env := map[string]string{runEnv: id}
	if detached {
		env[detachEnv] = "1"
	}
	for name, value := range env {
		if err := session.Setenv(name, value); err != nil {
			t.Fatal(err)
		}
	}
	return session
}

func stands(t *testing.T, server *Server, id string) runs.State {
	t.Helper()
	s, err := server.runs.Wait(context.Background(), id, true)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func exitOf(err error) int {
	var exit *ssh.ExitError
	if errors.As(err, &exit) {
		return exit.ExitStatus()
	}
	return 0
}

func TestWhatACommandWithARunLeftBehindIsFollowed(t *testing.T) {
	server, dial := followed(t, nil)
	client := dial()
	err := asRun(t, client, "f1", false).Run(`start "" /b ` + forever + ` 2>nul & exit 3`)
	if exitOf(err) != 3 {
		t.Fatal(err)
	}
	client.Close()
	if s := stands(t, server, "f1"); s.Over || s.Exit == nil || *s.Exit != 3 || len(s.Programs) == 0 {
		t.Fatalf("%+v", s)
	}
	if s, err := server.runs.Stop(context.Background(), "f1"); err != nil || !s.Over {
		t.Fatalf("%+v, %v", s, err)
	}
}

// The connection carries the output, so a command that does not go on by itself ends with it.
func TestACutConnectionEndsARunInTheForeground(t *testing.T) {
	server, dial := followed(t, nil)
	client := dial()
	session := asRun(t, client, "f1", false)
	out, _ := session.StdoutPipe()
	if err := session.Start(`start "" /b ` + forever + ` & echo started & ` + forever); err != nil {
		t.Fatal(err)
	}
	if _, err := out.Read(make([]byte, 1)); err != nil {
		t.Fatal(err)
	}
	client.Close()
	if s, err := server.runs.Wait(context.Background(), "f1", false); err != nil || !s.Over {
		t.Fatalf("%+v, %v", s, err)
	}
}
