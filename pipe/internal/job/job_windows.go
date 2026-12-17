// Package job ties a command, and every program it starts, to the call that started it: the
// call can end them all at once, or, once the command has ended, let what it left running go on.
package job

import (
	"os/exec"
	"sync"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Job is one command's Windows job object. Each program the command starts joins it.
type Job struct {
	handle windows.Handle
	once   sync.Once // the first of Kill and Release decides
}

// Start starts cmd inside a new job: suspended, so it runs nothing before it is in the job, then
// let go. A process of another session (a command run as the person at the screen) joins too.
func Start(cmd *exec.Cmd) (*Job, error) {
	handle, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		return nil, err
	}
	j := &Job{handle: handle}
	// Breakaway stays allowed, as Windows' own sshd allows it: a program may start another
	// outside the job on purpose.
	if err := j.limit(windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | windows.JOB_OBJECT_LIMIT_BREAKAWAY_OK); err != nil {
		windows.CloseHandle(handle)
		return nil, err
	}
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.CreationFlags |= windows.CREATE_SUSPENDED
	if err := cmd.Start(); err != nil {
		windows.CloseHandle(handle)
		return nil, err
	}
	if err := j.take(uint32(cmd.Process.Pid)); err != nil {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		windows.CloseHandle(handle)
		return nil, err
	}
	return j, nil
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
		_ = j.limit(windows.JOB_OBJECT_LIMIT_BREAKAWAY_OK)
		windows.CloseHandle(j.handle)
	})
}

func (j *Job) limit(flags uint32) error {
	var info windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION
	info.BasicLimitInformation.LimitFlags = flags
	_, err := windows.SetInformationJobObject(j.handle, windows.JobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&info)), uint32(unsafe.Sizeof(info)))
	return err
}

// take puts the suspended process pid in the job, then resumes its one thread.
func (j *Job) take(pid uint32) error {
	process, err := windows.OpenProcess(windows.PROCESS_SET_QUOTA|windows.PROCESS_TERMINATE, false, pid)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(process)
	if err := windows.AssignProcessToJobObject(j.handle, process); err != nil {
		return err
	}
	return resume(pid)
}

// resume resumes the threads of pid. exec closes the handle of the thread it started suspended,
// so the thread is found by its process.
func resume(pid uint32) error {
	snap, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPTHREAD, 0)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(snap)
	entry := windows.ThreadEntry32{Size: uint32(unsafe.Sizeof(windows.ThreadEntry32{}))}
	for err = windows.Thread32First(snap, &entry); err == nil; err = windows.Thread32Next(snap, &entry) {
		if entry.OwnerProcessID != pid {
			continue
		}
		thread, err := windows.OpenThread(windows.THREAD_SUSPEND_RESUME, false, entry.ThreadID)
		if err != nil {
			return err
		}
		_, err = windows.ResumeThread(thread)
		windows.CloseHandle(thread)
		if err != nil {
			return err
		}
	}
	return nil
}
