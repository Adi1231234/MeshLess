//go:build !windows

package sshd

import (
	"errors"
	"os"
)

func held([]byte) (*os.File, error) { return nil, errors.New("only on Windows") }
