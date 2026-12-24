// Package job ties a command, and every program it starts, to the call that started it: the
// call can end them all at once, or, once the command has ended, let what it left running go on.
package job

import (
	"os/exec"
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Job is one command's Windows job object. Each program the command starts joins it.
type Job struct {
	handle windows.Handle
	once   sync.Once // the first of Kill and Release decides
}

// Start starts cmd inside a new job. A process of another session (a command run as the person
// at the screen) joins too.
func Start(cmd *exec.Cmd) (*Job, error) {
	// Breakaway stays allowed, as Windows' own sshd allows it: a program may start another
	// outside the job on purpose.
	handle, err := create(windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | windows.JOB_OBJECT_LIMIT_BREAKAWAY_OK)
	if err != nil {
		return nil, err
	}
	if err := Launch(cmd, func(pid uint32) error { return take(handle, pid) }); err != nil {
		windows.CloseHandle(handle)
		return nil, err
	}
	return &Job{handle: handle}, nil
}

// Kill ends the command and everything it started that is still running.
func (j *Job) Kill() {
	j.once.Do(func() {
		_ = windows.TerminateJobObject(j.handle, 1)
		windows.CloseHandle(j.handle)
	})
}

// Release lets what the command started and left running go on (Start-Process, `start`).
func (j *Job) Release() {
	j.once.Do(func() {
		_ = limit(j.handle, windows.JOB_OBJECT_LIMIT_BREAKAWAY_OK)
		windows.CloseHandle(j.handle)
	})
}

// create makes a job with the given limits.
func create(flags uint32) (windows.Handle, error) {
	handle, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		return 0, err
	}
	if err := limit(handle, flags); err != nil {
		windows.CloseHandle(handle)
		return 0, err
	}
	return handle, nil
}

func limit(handle windows.Handle, flags uint32) error {
	var info windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION
	info.BasicLimitInformation.LimitFlags = flags
	_, err := windows.SetInformationJobObject(handle, windows.JobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&info)), uint32(unsafe.Sizeof(info)))
	return err
}

// take puts the process pid in the job.
func take(handle windows.Handle, pid uint32) error {
	process, err := windows.OpenProcess(Member, false, pid)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(process)
	return windows.AssignProcessToJobObject(handle, process)
}
