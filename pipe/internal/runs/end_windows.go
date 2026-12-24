package runs

import (
	"log"
	"time"

	"golang.org/x/sys/windows"
)

// end writes the end of the run down and tells everyone who waits for it. No program is left in
// the jobs, but the command may still be on its way out, and only then its exit code is sure.
func (r *Run) end() {
	if r.command != 0 {
		_, _ = windows.WaitForSingleObject(r.command, windows.INFINITE)
	}
	r.mu.Lock()
	now := time.Now()
	r.record.Members, r.record.Exit, r.record.Ended = nil, r.exit(), &now
	r.save()
	r.letGo()
	r.mu.Unlock()
	r.reg.remove(r)
}

// save writes the record. A full disk must not stop anyone from running the command that clears
// it, so a record that cannot be written only means that a new pipe could not take the run up.
func (r *Run) save() {
	if err := r.reg.files.save(r.id, r.record); err != nil {
		log.Printf("run %s: its record was not written: %v", r.id, err)
	}
}

// letGo closes what the run holds of Windows.
func (r *Run) letGo() {
	for _, j := range r.jobs {
		j.Close()
	}
	r.jobs = nil
	if r.command != 0 {
		_ = windows.CloseHandle(r.command)
		r.command = 0
	}
}
