package sshd

import "golang.org/x/crypto/ssh"

// cut ends the command and all it started when the channel closes (its requests end) before the command
// ended: the client's timeout, a call given up on, a lost connection. Requests that come while
// the command runs are refused (none means anything then); left unread they would stall the
// whole connection.
func cut(reqs <-chan *ssh.Request, ended <-chan struct{}, all started) {
	closed := make(chan struct{})
	go func() {
		for req := range reqs {
			_ = req.Reply(false, nil)
		}
		close(closed)
	}()
	select {
	case <-closed:
		all.Kill()
	case <-ended:
	}
}
