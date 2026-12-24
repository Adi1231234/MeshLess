package job

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

// Port hears what happens in nested jobs: a program started or ended, or none is left.
type Port struct {
	handle windows.Handle
}

// NewPort makes a port that hears nothing yet.
func NewPort() (*Port, error) {
	handle, err := windows.CreateIoCompletionPort(windows.InvalidHandle, 0, 0, 1)
	if err != nil {
		return nil, err
	}
	return &Port{handle: handle}, nil
}

// hear sends the events of a job to the port under key. Asked before the first program joins the
// job, since what happened earlier is not told.
func (p *Port) hear(job windows.Handle, key uintptr) error {
	info := struct { // JOBOBJECT_ASSOCIATE_COMPLETION_PORT
		key  uintptr
		port windows.Handle
	}{key, p.handle}
	_, err := windows.SetInformationJobObject(job, windows.JobObjectAssociateCompletionPortInformation,
		uintptr(unsafe.Pointer(&info)), uint32(unsafe.Sizeof(info)))
	return err
}

// Next waits for an event and tells whose it is: the key of its job. With wait false it takes
// only one that is already there. It fails when there is none, or the port is closed.
func (p *Port) Next(wait bool) (key uintptr, err error) {
	timeout := uint32(0)
	if wait {
		timeout = windows.INFINITE
	}
	var event uint32
	var pid uintptr // Windows calls it a pointer, but for a job it is a process id: Go must not hold it as one
	err = windows.GetQueuedCompletionStatus(p.handle, &event, &key,
		(**windows.Overlapped)(unsafe.Pointer(&pid)), timeout)
	return key, err
}

// Close ends the port.
func (p *Port) Close() { _ = windows.CloseHandle(p.handle) }
