package sshd

import (
	"fmt"
	"io"
	"os/exec"
	"time"

	"golang.org/x/crypto/ssh"

	"github.com/Adi1231234/MeshLess/pipe/internal/job"
	"github.com/Adi1231234/MeshLess/pipe/internal/runs"
)

// linger is how long, once a command has ended, a program it left running may keep its output
// open before that output is cut (output.go).
const linger = 2 * time.Second

// started is a command with everything it started: a job.Job, or a runs.Run that is followed.
type started interface {
	Kill()    // ends them all
	Release() // the command has ended: what it left running goes on
}

func start(cmd *exec.Cmd, as runAs, followed *runs.Registry) (started, error) {
	if as.run != "" {
		return followed.Start(cmd, as.run)
	}
	return job.Start(cmd)
}

// run starts command the way the system's own SSH server would (an empty one is a shell), as the
// service's account or, with as.user, as the person signed in at the PC's screen (with as.show,
// in a window on that screen as well, see internal/show). It joins
// its standard streams to the channel, and returns its exit code once all output is sent.
// With as.run what it started is followed until all of it has ended (internal/runs).
// The client's EOF only closes the command's input. A channel closed before the command ended
// (the client gave up on it, or the connection was lost) ends the command and everything it
// started (cut.go); what a command that ended left running goes on.
func run(ch ssh.Channel, reqs <-chan *ssh.Request, command string, as runAs, followed *runs.Registry) int {
	cmd, release, err := prepare(command, as)
	if err != nil {
		return refuse(ch, err)
	}
	defer release()
	outs, err := outputs(2)
	if err != nil {
		return refuse(ch, cannotStart(err))
	}
	cmd.Stdout, cmd.Stderr = outs[0].child, outs[1].child
	stdin, err := cmd.StdinPipe() // closed by Wait, so a client that never sends EOF cannot block it
	var all started
	if err == nil {
		all, err = start(cmd, as, followed)
	}
	if err != nil {
		for _, o := range outs {
			o.abandon()
		}
		return refuse(ch, cannotStart(err))
	}
	ended := make(chan struct{})
	go cut(reqs, ended, all)
	outs[0].start(ch)
	outs[1].start(ch.Stderr())
	go func() {
		_, _ = io.Copy(stdin, ch)
		_ = stdin.Close()
	}()
	err = cmd.Wait()
	close(ended)
	all.Release()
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
