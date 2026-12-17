//go:build !windows

// Package show is Windows only: there is no signed-in user's screen to show a command on.
package show

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
)

// Wrap is Windows only.
func Wrap(*exec.Cmd, string) error { return errors.New("showing a command is served on Windows only") }

// Main is Windows only.
func Main([]string) int {
	fmt.Fprintln(os.Stderr, "showing a command is served on Windows only")
	return 2
}
