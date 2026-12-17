package sshd

import (
	"fmt"
	"io"
	"time"

	"golang.org/x/crypto/ssh"

	"github.com/Adi1231234/MeshLess/pipe/internal/session"
)

// linger is how long, once a command has ended, a program it left running may keep its output
// open before that output is cut (output.go).
const linger = 2 * time.Second

// run starts command the way the system's own SSH server would (an empty one is a shell), as the
// service's account or, with asUser, as the person signed in at the PC's screen. It joins
// its standard streams to the channel, and returns its exit code once all output is sent.
// When the client closes its side, the command's input closes too and the command decides
// what that means; it is not killed here.
func run(ch ssh.Channel, command string, asUser bool) int {
	cmd := shellCommand(command)
	if asUser {
		release, err := session.AsUser(cmd)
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
	if err == nil {
		err = cmd.Start()
	}
	if err != nil {
		for _, o := range outs {
			o.abandon()
		}
		fmt.Fprintf(ch.Stderr(), "MeshLess: cannot start the command: %v\n", err)
		return 127
	}
	outs[0].start(ch)
	outs[1].start(ch.Stderr())
	go func() {
		_, _ = io.Copy(stdin, ch)
		_ = stdin.Close()
	}()
	err = cmd.Wait()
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
