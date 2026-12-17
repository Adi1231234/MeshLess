//go:build !windows

package shell

import (
	"errors"
	"io"
)

// Start is Windows only.
func Start() (io.ReadWriteCloser, error) {
	return nil, errors.New("the shell is served on Windows only")
}
