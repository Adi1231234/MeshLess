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
	token, err := userToken()
	if err != nil {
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

// SignedIn names the person signed in at the PC's screen as DOMAIN\name, or "" when no one is.
func SignedIn() (string, error) {
	token, err := userToken()
	if errors.Is(err, errNoUser) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	defer token.Close()
	user, err := token.GetTokenUser()
	if err != nil {
		return "", err
	}
	name, domain, _, err := user.User.Sid.LookupAccount("")
	if err != nil {
		return "", err
	}
	return domain + `\` + name, nil
}

// userToken is the token of the person signed in at the PC's screen. Only SYSTEM may take it.
func userToken() (windows.Token, error) {
	id := windows.WTSGetActiveConsoleSessionId()
	if id == noSession {
		return 0, errNoUser
	}
	var token windows.Token
	if err := windows.WTSQueryUserToken(id, &token); err != nil {
		if errors.Is(err, windows.ERROR_NO_TOKEN) {
			return 0, errNoUser
		}
		return 0, err
	}
	return token, nil
}
