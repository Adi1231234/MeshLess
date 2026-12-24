package job

import (
	"errors"
	"slices"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Nested is two jobs, one in the other, that keep hold of everything a program starts. The inner
// one lets a program break away and the outer one does not: a program that asks to start another
// outside its job (which one strict job would refuse) starts it, and it stays in the outer job.
// Only what Windows starts on a program's behalf escapes: WMI, scheduled tasks, services.
type Nested struct {
	outer, inner windows.Handle
}

// NewNested puts process, opened with Member access, in a pair of its own. What happens there
// goes to port as events of key. With killOnClose, its programs end with the last handle to it.
func NewNested(process windows.Handle, port *Port, key uintptr, killOnClose bool) (*Nested, error) {
	flags := uint32(0)
	if killOnClose {
		flags = windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	}
	n := &Nested{}
	var err error
	if n.outer, err = create(flags); err != nil {
		return nil, err
	}
	if n.inner, err = create(windows.JOB_OBJECT_LIMIT_BREAKAWAY_OK); err == nil {
		err = port.hear(n.outer, key)
	}
	for _, j := range []windows.Handle{n.outer, n.inner} {
		if err == nil {
			err = windows.AssignProcessToJobObject(j, process)
		}
	}
	if err != nil {
		n.Close()
		return nil, err
	}
	return n, nil
}

// LetGo lets the programs outlive the last handle to the pair.
func (n *Nested) LetGo() error { return limit(n.outer, 0) }

// Pids are the programs in the pair that still run. Those that broke away from the inner job go
// back into it, since in the outer one alone they could not start one that breaks away in turn.
func (n *Nested) Pids() ([]uint32, error) {
	all, err := pids(n.outer)
	if err != nil {
		return nil, err
	}
	inside, err := pids(n.inner)
	if err != nil {
		return nil, err
	}
	for _, pid := range all {
		if !slices.Contains(inside, pid) {
			_ = take(n.inner, pid) // it may have ended meanwhile
		}
	}
	return all, nil
}

// pids are the programs in a job, and in the jobs in it.
func pids(job windows.Handle) ([]uint32, error) {
	for room := 64; ; room *= 2 {
		// JOBOBJECT_BASIC_PROCESS_ID_LIST: two 32-bit counts, then the ids, each as wide as a pointer.
		list := make([]uintptr, 1+room)
		err := windows.QueryInformationJobObject(job, windows.JobObjectBasicProcessIdList,
			uintptr(unsafe.Pointer(&list[0])), uint32(len(list))*uint32(unsafe.Sizeof(list[0])), nil)
		if errors.Is(err, windows.ERROR_MORE_DATA) {
			continue
		}
		if err != nil {
			return nil, err
		}
		in := make([]uint32, (*[2]uint32)(unsafe.Pointer(&list[0]))[1])
		for i := range in {
			in[i] = uint32(list[1+i])
		}
		return in, nil
	}
}

// Kill ends every program in the pair.
func (n *Nested) Kill() error { return windows.TerminateJobObject(n.outer, 1) }

// Close lets go of the pair.
func (n *Nested) Close() {
	_ = windows.CloseHandle(n.inner)
	_ = windows.CloseHandle(n.outer)
}
