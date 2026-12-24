package runs

import (
	"errors"
	"unsafe"

	"golang.org/x/sys/windows"
)

// system is the id of Windows' own first process. It starts with Windows, so the time it was
// created names this start of the PC, and no change of the clock alters it.
const system = 4

// process is a running program as Windows lists it.
type process struct {
	member
	Parent uint32 // the id its parent had; that id may be another program's by now
	Name   string
}

// processes lists every running program by id, in one look.
func processes() (map[uint32]process, error) {
	size := uint32(512 << 10)
	for {
		buf := make([]uint64, size/8) // aligned as the entries need
		base := unsafe.Pointer(&buf[0])
		err := windows.NtQuerySystemInformation(windows.SystemProcessInformation, base, size, &size)
		if errors.Is(err, windows.STATUS_INFO_LENGTH_MISMATCH) {
			size += 128 << 10 // more may start before the next look
			continue
		}
		if err != nil {
			return nil, err
		}
		return parse(base), nil
	}
}

func parse(base unsafe.Pointer) map[uint32]process {
	all := map[uint32]process{}
	for {
		p := (*windows.SYSTEM_PROCESS_INFORMATION)(base)
		if p.NumberOfThreads > 0 { // without a thread it has ended, and something holds a handle to it
			pid := uint32(p.UniqueProcessID)
			all[pid] = process{member: member{Pid: pid, Born: p.CreateTime},
				Parent: uint32(p.InheritedFromUniqueProcessID), Name: p.ImageName.String()}
		}
		if p.NextEntryOffset == 0 {
			return all
		}
		base = unsafe.Add(base, p.NextEntryOffset)
	}
}
