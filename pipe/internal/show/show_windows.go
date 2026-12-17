// Package show puts a command run as the signed-in user on that person's screen, in a console
// window that closes when the command ends, while its output still goes back to the caller
// (MESHLESS_SHOW, docs/protocol.md). Go's exec cannot name the desktop a process starts on, so
// the command goes through this program twice:
//
//	show-command APP LINE TITLE  hidden, as the user: starts show-here on the screen's desktop, waits
//	show-here APP LINE           in its own console window: runs the command, copying its output there
package show

import (
	"fmt"
	"os"
	"os/exec"
	"syscall"

	"golang.org/x/sys/windows"
)

// Wrap makes cmd, whose program and command line are already set, run through show-command,
// its window titled with title, or with the command line when title is empty. What is set
// after Wrap (the user's token, environment, folder) applies to it as to cmd.
func Wrap(cmd *exec.Cmd, title string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	line := cmd.SysProcAttr.CmdLine
	if line == "" {
		line = windows.ComposeCommandLine(cmd.Args)
	}
	if title == "" {
		title = line
	}
	cmd.Args = []string{exe, "show-command", cmd.Path, line, title}
	cmd.Path = exe
	cmd.SysProcAttr.CmdLine = windows.ComposeCommandLine(cmd.Args)
	return nil
}

// Main runs one stage: args are the stage's name and its arguments. It returns the exit code.
func Main(args []string) int {
	switch {
	case len(args) == 4 && args[0] == "show-command":
		return onScreen(args[1], args[2], args[3])
	case len(args) == 3 && args[0] == "show-here":
		return here(args[1], args[2])
	}
	fmt.Fprintln(os.Stderr, "usage: MeshLess-pipe show-command APP LINE TITLE | show-here APP LINE")
	return 2
}
