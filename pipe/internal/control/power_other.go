//go:build !windows

package control

import "errors"

var errWindowsOnly = errors.New("served on Windows only")

func shutDown(bool) error { return errWindowsOnly }

func sleep() error { return errWindowsOnly }
