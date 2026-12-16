package sshd

import (
	"io"
	"log"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

// serveSession waits for the one thing a session asks for: a command, a shell or SFTP.
func serveSession(ch ssh.Channel, reqs <-chan *ssh.Request) {
	defer ch.Close()
	for req := range reqs {
		switch req.Type {
		case "exec":
			var payload struct{ Command string }
			if ssh.Unmarshal(req.Payload, &payload) != nil {
				_ = req.Reply(false, nil)
				continue
			}
			_ = req.Reply(true, nil)
			exit(ch, run(ch, payload.Command))
			return
		case "shell":
			_ = req.Reply(true, nil)
			exit(ch, run(ch, ""))
			return
		case "subsystem":
			var payload struct{ Name string }
			ok := ssh.Unmarshal(req.Payload, &payload) == nil && payload.Name == "sftp"
			_ = req.Reply(ok, nil)
			if ok {
				exit(ch, serveFiles(ch))
				return
			}
		case "env":
			_ = req.Reply(true, nil) // accepted and ignored: commands get the service's environment
		default:
			_ = req.Reply(false, nil) // e.g. pty-req: output stays plain text
		}
	}
}

// serveFiles runs SFTP until the client ends it, and returns the exit code to report, as
// OpenSSH does for a subsystem (scp treats a missing one as a failure).
func serveFiles(ch ssh.Channel) int {
	server, err := sftp.NewServer(ch)
	if err == nil {
		err = server.Serve()
	}
	if err != nil && err != io.EOF {
		log.Printf("sftp: %v", err)
		return 1
	}
	return 0
}

func exit(ch ssh.Channel, code int) {
	status := struct{ Status uint32 }{uint32(code)}
	_, _ = ch.SendRequest("exit-status", false, ssh.Marshal(&status))
}
