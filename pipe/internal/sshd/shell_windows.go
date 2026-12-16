package sshd

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
)

// shellCommand hands the command line to cmd.exe exactly as received, as Windows' own OpenSSH
// does, so quoting written for that server means the same here.
func shellCommand(command string) *exec.Cmd {
	shell := filepath.Join(os.Getenv("SystemRoot"), "System32", "cmd.exe")
	cmd := exec.Command(shell)
	if command != "" {
		cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `cmd.exe /c ` + command}
	}
	return cmd
}
