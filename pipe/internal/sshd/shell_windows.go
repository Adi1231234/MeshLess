package sshd

import (
	"os/exec"
	"path/filepath"
	"syscall"

	"golang.org/x/sys/windows"
)

// shellCommand hands the command line to cmd.exe exactly as received, as Windows' own OpenSSH
// does, so quoting written for that server means the same here.
func shellCommand(command string) *exec.Cmd {
	system, err := windows.GetSystemDirectory()
	cmd := exec.Command(filepath.Join(system, "cmd.exe"))
	if err != nil {
		cmd.Err = err // Start reports it
	}
	if command != "" {
		cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `cmd.exe /c ` + command}
	}
	return cmd
}
