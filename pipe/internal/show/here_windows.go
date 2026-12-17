package show

import (
	"fmt"
	"io"
	"os"
	"os/exec"
	"os/signal"
	"syscall"
	"time"
)

// here runs the command in this console window, its output going both to the window and to
// this process's own output. Ctrl+C in the window is the command's to handle: this process
// waits for it either way.
func here(app, line string) int {
	signal.Ignore(os.Interrupt)
	var window io.Writer
	if f, err := os.OpenFile("CONOUT$", os.O_WRONLY, 0); err == nil {
		window = f
	} // else still run it, unseen
	return runCopied(app, line, os.Stdin, os.Stdout, os.Stderr, window)
}

// runCopied runs the command with input in, output to out and errs, and a copy of both to
// window (if any). It returns the command's exit code, or 127 when it could not start.
func runCopied(app, line string, in io.Reader, out, errs, window io.Writer) int {
	if window != nil {
		out, errs = io.MultiWriter(out, window), io.MultiWriter(errs, window)
	}
	cmd := &exec.Cmd{Path: app, Args: []string{app}, SysProcAttr: &syscall.SysProcAttr{CmdLine: line}}
	cmd.Stdin, cmd.Stdout, cmd.Stderr = in, out, errs
	cmd.WaitDelay = 2 * time.Second // a program it left running may hold the output open
	err := cmd.Run()
	if cmd.ProcessState != nil {
		return cmd.ProcessState.ExitCode()
	}
	fmt.Fprintf(errs, "MeshLess: cannot start the command: %v\n", err)
	return 127
}
