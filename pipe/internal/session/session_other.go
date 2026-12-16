//go:build !windows

package session

import (
	"errors"
	"io"
	"os/exec"
)

// StartScreen is Windows only.
func StartScreen() (io.ReadWriteCloser, error) {
	return nil, errors.New("the screen is served on Windows only")
}

// AsUser is Windows only.
func AsUser(*exec.Cmd) (func(), error) {
	return nil, errors.New("running as the signed-in user is served on Windows only")
}
