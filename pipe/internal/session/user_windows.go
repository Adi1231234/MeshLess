package session

import (
	"errors"
	"os/exec"
	"strings"
	"syscall"

	"golang.org/x/sys/windows"
)

var errNoUser = errors.New("no one is signed in at this PC's screen")

// AsUser makes cmd run as the person signed in at the PC's screen, with their own token (the
// one their own programs get, without administrator rights under UAC), their environment and
// their home folder, and with no console window in their session. Only a service running as
// SYSTEM may take that token. release closes it once cmd has started.
func AsUser(cmd *exec.Cmd) (release func(), err error) {
	id := windows.WTSGetActiveConsoleSessionId()
	if id == noSession {
		return nil, errNoUser
	}
	var token windows.Token
	if err := windows.WTSQueryUserToken(id, &token); err != nil {
		if errors.Is(err, windows.ERROR_NO_TOKEN) {
			return nil, errNoUser
		}
		return nil, err
	}
	env, err := token.Environ(false)
	if err != nil {
		token.Close()
		return nil, err
	}
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.Token = syscall.Token(token)
	cmd.SysProcAttr.CreationFlags |= windows.CREATE_NO_WINDOW
	cmd.Env = env
	cmd.Dir = home(env)
	return func() { token.Close() }, nil
}

func home(env []string) string {
	for _, kv := range env {
		if dir, ok := strings.CutPrefix(kv, "USERPROFILE="); ok {
			return dir
		}
	}
	return ""
}
