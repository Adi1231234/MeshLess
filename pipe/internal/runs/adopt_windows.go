package runs

import (
	"errors"

	"golang.org/x/sys/windows"

	"github.com/Adi1231234/MeshLess/pipe/internal/job"
)

// errGone says that a program ended before it could be taken into a job.
var errGone = errors.New("the program has ended")

// find is the run id, when it is not over, or else its record. A run that this pipe does not
// follow yet is taken up from its record.
func (r *Registry) find(id string) (*Run, record, error) {
	if r == nil {
		return nil, record{}, errNone
	}
	r.mu.Lock()
	if run := r.live[id]; run != nil {
		r.mu.Unlock()
		return run, record{}, nil
	}
	rec, err := r.files.load(id)
	if err != nil || rec.Ended != nil {
		r.mu.Unlock()
		return nil, rec, err
	}
	run := r.add(id)
	run.mu.Lock() // new, so nobody has it: this does not wait
	r.mu.Unlock()
	defer run.mu.Unlock()
	run.record = rec
	if err := run.adopt(); err != nil {
		run.letGo()
		r.remove(run)
		return nil, rec, err
	}
	return run, rec, nil
}

// adopt takes the run's programs that still run into jobs of this pipe. Each gets a pair of its
// own: they sit in different ones of the old jobs, and one new job could not take them all.
// What they start meanwhile is looked for until nothing new is found.
func (r *Run) adopt() error {
	known := map[member]bool{}
	for _, m := range r.record.Members {
		known[m] = true
	}
	joined := map[member]bool{}
	for more := true; more; {
		more = false
		all, err := processes()
		if err != nil {
			return err
		}
		if all[system].Born != r.record.Boot {
			break // the PC was restarted, and nothing outlives that
		}
		for _, m := range survivors(known, all) {
			known[m] = true
			if joined[m] {
				continue
			}
			if err := r.join(m, false); err != nil && !errors.Is(err, errGone) {
				return err
			}
			joined[m], more = true, true
		}
	}
	if len(r.jobs) == 0 {
		r.empty = true
		go r.end()
	}
	return nil
}

// survivors are the running programs that are known to be in a run, or that one of its programs
// started (also one that has ended since). A program that merely got the id of one of them is
// told by its time of creation.
func survivors(known map[member]bool, all map[uint32]process) []member {
	ours := map[uint32]int64{} // the creation time by id
	for m := range known {
		ours[m.Pid] = m.Born
	}
	started := func(p process) bool {
		born, ok := ours[p.Parent]
		if !ok || p.Born < born {
			return false
		}
		now, runs := all[p.Parent]
		return !runs || now.Born == born || p.Born < now.Born // else its parent is the id's new owner
	}
	found := map[member]bool{}
	for more := true; more; {
		more = false
		for _, p := range all {
			if !found[p.member] && (known[p.member] || started(p)) {
				found[p.member], ours[p.Pid], more = true, p.Born, true
			}
		}
	}
	out := make([]member, 0, len(found))
	for m := range found {
		out = append(out, m)
	}
	return out
}

// join puts a program that runs in a pair of jobs of its own, and keeps the command's handle.
func (r *Run) join(m member, killOnClose bool) error {
	process, err := windows.OpenProcess(job.Member|windows.PROCESS_QUERY_LIMITED_INFORMATION|windows.SYNCHRONIZE, false, m.Pid)
	if errors.Is(err, windows.ERROR_INVALID_PARAMETER) {
		return errGone
	}
	if err != nil {
		return err
	}
	if !is(process, m) {
		_ = windows.CloseHandle(process)
		return errGone
	}
	j, err := job.NewNested(process, r.reg.port, r.key, killOnClose)
	if err == nil {
		r.jobs = append(r.jobs, j)
	} else if !is(process, m) {
		err = errGone
	}
	if err == nil && m == r.record.Command {
		r.command = process
		return nil
	}
	_ = windows.CloseHandle(process)
	return err
}

// is tells whether process is m and still runs.
func is(process windows.Handle, m member) bool {
	var born, exit, kernel, user windows.Filetime
	if windows.GetProcessTimes(process, &born, &exit, &kernel, &user) != nil {
		return false
	}
	ended, _ := windows.WaitForSingleObject(process, 0)
	return ended != windows.WAIT_OBJECT_0 && int64(born.HighDateTime)<<32|int64(born.LowDateTime) == m.Born
}
