package sshd

import (
	"errors"
	"io"
	"log"

	"golang.org/x/crypto/ssh"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
	"github.com/Adi1231234/MeshLess/pipe/internal/runs"
)

// inputMost is how much input a command that goes on by itself may get.
const inputMost = 16 << 20

// detach starts command as run does, but lets it go on without its session: the answer, once it
// runs, is the path of the file its output goes to.
func detach(ch *clock, reqs <-chan *ssh.Request, command string, as runAs, followed *runs.Registry, report event.Report) int {
	go ssh.DiscardRequests(reqs)
	input, err := wholeInput(ch)
	if err != nil {
		return refuse(ch, cannotStart(err))
	}
	cmd, release, err := prepare(command, as)
	if err != nil {
		return refuse(ch, err)
	}
	defer release()
	stdin, err := held(input)
	if err != nil {
		return refuse(ch, cannotStart(err))
	}
	defer stdin.Close() // the command has its own handle
	cmd.Stdin = stdin
	path, err := followed.Detach(cmd, as.run)
	if err != nil {
		return refuse(ch, cannotStart(err))
	}
	go func() {
		if err := cmd.Wait(); cmd.ProcessState == nil {
			log.Printf("run %s: its command's end was not seen: %v", as.run, err)
		} else if d := ch.ran(cmd.ProcessState.ExitCode(), as); d != nil {
			report(event.CommandRun, d)
		}
	}()
	_, _ = io.WriteString(ch, path+"\n")
	return 0
}

// wholeInput reads the command's input up to the client's EOF: no one could send it more later.
func wholeInput(ch ssh.Channel) ([]byte, error) {
	input, err := io.ReadAll(io.LimitReader(ch, inputMost+1))
	if err != nil {
		return nil, err
	}
	if len(input) > inputMost {
		return nil, errors.New("its input is over 16 MiB")
	}
	// A lost connection ends the input as well. Any answer to this, a refusal too, says that
	// the client is still there, so that was all of its input.
	_, err = ch.SendRequest("keepalive@openssh.com", true, nil)
	return input, err
}
