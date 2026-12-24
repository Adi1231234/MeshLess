package sshd

import (
	"fmt"
	"io"
	"os/exec"
	"time"

	"golang.org/x/crypto/ssh"

	"github.com/Adi1231234/MeshLess/pipe/internal/job"
	"github.com/Adi1231234/MeshLess/pipe/internal/session"
	shown "github.com/Adi1231234/MeshLess/pipe/internal/show"
)

// linger is how long, once a command has ended, a program it left running may keep its output
// open before that output is cut (output.go).
const linger = 2 * time.Second

// runAs is how a session asked for its command to run (session.go).
type runAs struct {
	user, show bool
	title      string // of the shown window; empty: the command line
	ahead      bool   // it waits for what it is to run (clock.go)
}

// run starts command the way the system's own SSH server would (an empty one is a shell), as the
// service's account or, with as.user, as the person signed in at the PC's screen (with as.show,
// in a window on that screen as well, see internal/show). It joins
// its standard streams to the channel, and returns its exit code once all output is sent.
// The client's EOF only closes the command's input. A channel closed before the command ended
// (the client gave up on it, or the connection was lost) ends the command and everything it
// started (cut.go); what a command that ended left running goes on.
func run(ch ssh.Channel, reqs <-chan *ssh.Request, command string, as runAs) int {
	cmd := shellCommand(command)
	if as.user {
		release, err := asUserShown(cmd, as)
		if err != nil {
			fmt.Fprintf(ch.Stderr(), "MeshLess: cannot run as the signed-in user: %v\n", err)
			return 127
		}
		defer release()
	}
	outs, err := outputs(2)
	if err != nil {
		fmt.Fprintf(ch.Stderr(), "MeshLess: cannot start the command: %v\n", err)
		return 127
	}
	cmd.Stdout, cmd.Stderr = outs[0].child, outs[1].child
	stdin, err := cmd.StdinPipe() // closed by Wait, so a client that never sends EOF cannot block it
	var started *job.Job
	if err == nil {
		started, err = job.Start(cmd)
	}
	if err != nil {
		for _, o := range outs {
			o.abandon()
		}
		fmt.Fprintf(ch.Stderr(), "MeshLess: cannot start the command: %v\n", err)
		return 127
	}
	ended := make(chan struct{})
	go cut(reqs, ended, started)
	outs[0].start(ch)
	outs[1].start(ch.Stderr())
	go func() {
		_, _ = io.Copy(stdin, ch)
		_ = stdin.Close()
	}()
	err = cmd.Wait()
	close(ended)
	started.Release()
	for _, o := range outs {
		o.end()
	}
	for _, o := range outs {
		<-o.done
	}
	_ = ch.CloseWrite()
	if cmd.ProcessState != nil {
		return cmd.ProcessState.ExitCode()
	}
	fmt.Fprintf(ch.Stderr(), "MeshLess: %v\n", err)
	return 1
}

// asUserShown makes cmd run as the signed-in user, through show-command when as.show is set.
func asUserShown(cmd *exec.Cmd, as runAs) (release func(), err error) {
	if as.show {
		if err := shown.Wrap(cmd, as.title); err != nil {
			return nil, err
		}
	}
	return session.AsUser(cmd)
}

// outputs makes n output pipes, or none.
func outputs(n int) ([]*output, error) {
	outs := make([]*output, 0, n)
	for range n {
		o, err := newOutput(linger)
		if err != nil {
			for _, made := range outs {
				made.abandon()
			}
			return nil, err
		}
		outs = append(outs, o)
	}
	return outs, nil
}
