package sshd

import (
	"log"

	"github.com/Adi1231234/MeshLess/pipe/internal/files"
	"golang.org/x/crypto/ssh"
)

// asUserEnv, set to "user" on a session before its command, runs that command as the person
// signed in at the PC's screen instead of as the service's own account. SFTP is not affected.
// showEnv, set to "1" as well, also shows the command in a window on that person's screen,
// titled with titleEnv when set (the command as the client wrote it), else the command line.
const (
	asUserEnv = "MESHLESS_AS"
	showEnv   = "MESHLESS_SHOW"
	titleEnv  = "MESHLESS_TITLE"
)

// serveSession waits for the one thing a session asks for: a command, a shell or SFTP.
func serveSession(ch ssh.Channel, reqs <-chan *ssh.Request) {
	defer ch.Close()
	var as runAs
	for req := range reqs {
		switch req.Type {
		case "exec":
			var payload struct{ Command string }
			if ssh.Unmarshal(req.Payload, &payload) != nil {
				_ = req.Reply(false, nil)
				continue
			}
			_ = req.Reply(true, nil)
			exit(ch, run(ch, reqs, payload.Command, as))
			return
		case "shell":
			_ = req.Reply(true, nil)
			exit(ch, run(ch, reqs, "", as))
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
			// Accepted; only asUserEnv, showEnv and titleEnv mean anything: commands get their
			// account's environment.
			var payload struct{ Name, Value string }
			if ssh.Unmarshal(req.Payload, &payload) == nil {
				switch payload.Name {
				case asUserEnv:
					as.user = payload.Value == "user"
				case showEnv:
					as.show = payload.Value == "1"
				case titleEnv:
					as.title = payload.Value
				}
			}
			_ = req.Reply(true, nil)
		default:
			_ = req.Reply(false, nil) // e.g. pty-req: output stays plain text
		}
	}
}

// serveFiles runs SFTP until the client ends it, and returns the exit code to report, as
// OpenSSH does for a subsystem (scp treats a missing one as a failure).
func serveFiles(ch ssh.Channel) int {
	if err := files.Serve(ch); err != nil {
		log.Printf("sftp: %v", err)
		return 1
	}
	return 0
}

func exit(ch ssh.Channel, code int) {
	status := struct{ Status uint32 }{uint32(code)}
	_, _ = ch.SendRequest("exit-status", false, ssh.Marshal(&status))
}
