package sshd

import (
	"fmt"
	"os/exec"

	"golang.org/x/crypto/ssh"

	"github.com/Adi1231234/MeshLess/pipe/internal/session"
	shown "github.com/Adi1231234/MeshLess/pipe/internal/show"
)

// runAs is how a session asked for its command to run (session.go).
type runAs struct {
	user, show bool
	title      string // of the shown window; empty: the command line
	ahead      bool   // it waits for what it is to run (clock.go)
	run        string // the id it is followed under; empty: it is not
	detach     bool   // it goes on without its session (detach.go)
}

// prepare makes the command, not started yet, to run as the account that as names. release is
// called once it has started, or will not.
func prepare(command string, as runAs) (cmd *exec.Cmd, release func(), err error) {
	cmd = shellCommand(command)
	if !as.user {
		return cmd, func() {}, nil
	}
	if as.show {
		err = shown.Wrap(cmd, as.title)
	}
	if err == nil {
		release, err = session.AsUser(cmd)
	}
	if err != nil {
		return nil, nil, fmt.Errorf("cannot run as the signed-in user: %w", err)
	}
	return cmd, release, nil
}

func cannotStart(err error) error { return fmt.Errorf("cannot start the command: %w", err) }

// refuse tells the client why its command did not run, and returns the exit code that says so.
func refuse(ch ssh.Channel, why error) int {
	fmt.Fprintf(ch.Stderr(), "MeshLess: %v\n", why)
	return 127
}
