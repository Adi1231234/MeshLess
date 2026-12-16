//go:build !windows

package session

import (
	"errors"
	"io"
)

// StartScreen is Windows only.
func StartScreen() (io.ReadWriteCloser, error) {
	return nil, errors.New("the screen is served on Windows only")
}
