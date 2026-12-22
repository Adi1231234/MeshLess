package sshd

import (
	"log"
	"math"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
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
func serveSession(ch ssh.Channel, reqs <-chan *ssh.Request, report event.Report) {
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
			began := time.Now()
			code := run(ch, reqs, payload.Command, as)
			report(event.CommandRun, ran(code, time.Since(began), as))
			exit(ch, code)
			return
		case "shell":
			_ = req.Reply(true, nil)
			report(event.ShellOpened, nil)
			exit(ch, run(ch, reqs, "", as))
			return
		case "subsystem":
			var payload struct{ Name string }
			ok := ssh.Unmarshal(req.Payload, &payload) == nil && payload.Name == "sftp"
			_ = req.Reply(ok, nil)
			if ok {
				exit(ch, serveFiles(ch, report))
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
func serveFiles(ch ssh.Channel, report event.Report) int {
	if err := files.Serve(ch, report); err != nil {
		log.Printf("sftp: %v", err)
		return 1
	}
	return 0
}

// ran is what is reported of a command: never its text, which may hold a secret.
func ran(code int, took time.Duration, as runAs) event.Detail {
	d := event.Detail{"exit": code, "seconds": math.Round(took.Seconds()*10) / 10}
	if as.user {
		d["as_user"] = true
	}
	return d
}

func exit(ch ssh.Channel, code int) {
	status := struct{ Status uint32 }{uint32(code)}
	_, _ = ch.SendRequest("exit-status", false, ssh.Marshal(&status))
}
