//go:build !windows

package sshd

import "os/exec"

// shellCommand runs the command line with the system shell.
func shellCommand(command string) *exec.Cmd {
	if command == "" {
		return exec.Command("/bin/sh")
	}
	return exec.Command("/bin/sh", "-c", command)
}
