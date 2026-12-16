// Package session starts this program's screen helper in the session at the PC's console, as
// SYSTEM, the way MeshCentral's agent starts its desktop helper: the service's own token, moved
// to that session. The helper lives only as long as one viewer.
package session

import (
	"bufio"
	"errors"
	"io"
	"log"
	"os"
	"os/exec"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	tokenSessionID = 12         // TOKEN_INFORMATION_CLASS TokenSessionId
	noConsole      = 0x08000000 // CREATE_NO_WINDOW: no console window on that person's screen
	noSession      = 0xffffffff
)

// StartScreen runs `<this exe> screen-helper` at the console and returns its stdin and stdout
// as one stream. Closing the stream ends the helper.
func StartScreen() (io.ReadWriteCloser, error) {
	token, err := consoleToken()
	if err != nil {
		return nil, err
	}
	defer token.Close()
	exe, err := os.Executable()
	if err != nil {
		return nil, err
	}
	cmd := exec.Command(exe, "screen-helper")
	cmd.SysProcAttr = &syscall.SysProcAttr{Token: syscall.Token(token), CreationFlags: noConsole}
	cmd.WaitDelay = 5 * time.Second
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	go followRequests(stderr)
	return &helper{cmd: cmd, Reader: stdout, in: stdin}, nil
}

// consoleToken is a copy of this service's SYSTEM token, moved to the console session.
func consoleToken() (windows.Token, error) {
	id := windows.WTSGetActiveConsoleSessionId()
	if id == noSession {
		return 0, errors.New("no session at the console right now")
	}
	var own, dup windows.Token
	if err := windows.OpenProcessToken(windows.CurrentProcess(), windows.TOKEN_ALL_ACCESS, &own); err != nil {
		return 0, err
	}
	defer own.Close()
	err := windows.DuplicateTokenEx(own, windows.MAXIMUM_ALLOWED, nil,
		windows.SecurityImpersonation, windows.TokenPrimary, &dup)
	if err == nil {
		err = windows.SetTokenInformation(dup, tokenSessionID, (*byte)(unsafe.Pointer(&id)), 4)
	}
	if err != nil {
		dup.Close()
		return 0, err
	}
	return dup, nil
}

// followRequests reads the helper's stderr: "sas" asks for Ctrl+Alt+Del, anything else is logged.
func followRequests(stderr io.Reader) {
	lines := bufio.NewScanner(stderr)
	for lines.Scan() {
		if lines.Text() == "sas" {
			sendSAS()
			continue
		}
		log.Printf("screen: %s", lines.Text())
	}
}

type helper struct {
	cmd *exec.Cmd
	io.Reader
	in io.WriteCloser
}

func (h *helper) Write(p []byte) (int, error) { return h.in.Write(p) }

// Close ends the helper: it stops once its input closes.
func (h *helper) Close() error {
	_ = h.in.Close()
	return h.cmd.Wait()
}
