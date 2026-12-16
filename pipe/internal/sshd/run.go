package sshd

import (
	"fmt"
	"io"
	"time"

	"golang.org/x/crypto/ssh"

	"github.com/Adi1231234/meshless/pipe/internal/session"
)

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
			fmt.Fprintf(ch.Stderr(), "meshless: cannot run as the signed-in user: %v\n", err)
			return 127
		}
		defer release()
	}
	cmd.Stdout = ch
	cmd.Stderr = ch.Stderr()
	// A program the command leaves running may hold the output open; once the command itself
	// has ended, give its last output a moment and then stop waiting for that program.
	cmd.WaitDelay = 2 * time.Second
	stdin, err := cmd.StdinPipe() // closed by Wait, so a client that never sends EOF cannot block it
	if err == nil {
		err = cmd.Start()
	}
	if err != nil {
		fmt.Fprintf(ch.Stderr(), "meshless: cannot start the command: %v\n", err)
		return 127
	}
	go func() {
		_, _ = io.Copy(stdin, ch)
		_ = stdin.Close()
	}()
	err = cmd.Wait()
	_ = ch.CloseWrite()
	if cmd.ProcessState != nil {
		return cmd.ProcessState.ExitCode()
	}
	fmt.Fprintf(ch.Stderr(), "meshless: %v\n", err)
	return 1
}
