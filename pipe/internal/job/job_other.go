//go:build !windows

// Package job ties a command to the call that started it. Elsewhere than Windows only the
// command itself is ended: the pipe serves its PCs on Windows.
package job

import (
	"os/exec"
	"sync"
)

// Job is one command's process.
type Job struct {
	cmd  *exec.Cmd
	once sync.Once
}

// Start starts cmd.
func Start(cmd *exec.Cmd) (*Job, error) {
	return &Job{cmd: cmd}, cmd.Start()
}

// Kill ends the command.
func (j *Job) Kill() {
	j.once.Do(func() { _ = j.cmd.Process.Kill() })
}

// Release leaves the command alone.
func (j *Job) Release() {
	j.once.Do(func() {})
}
