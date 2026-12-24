package runs

import (
	"log"
	"slices"
	"sync"

	"golang.org/x/sys/windows"

	"github.com/Adi1231234/MeshLess/pipe/internal/job"
)

// stillActive is the exit code Windows gives for a program that has not ended.
const stillActive = 259

// Run is a run that is not over: the jobs its programs are in, and its record.
type Run struct {
	id   string
	key  uintptr // of its jobs' events
	reg  *Registry
	done chan struct{} // closed when it is over, or did not start
	once sync.Once     // the first of Kill and Release decides

	mu      sync.Mutex // for what follows, and for the record's file
	jobs    []*job.Nested
	command windows.Handle // 0 when the command had ended before this pipe took the run up
	record  record
	empty   bool          // no program is left
	changed chan struct{} // closed, and another made, whenever the record changes
}

// Kill ends the command and everything in its run, unless Release came first.
func (r *Run) Kill() {
	r.once.Do(func() { _ = r.stop() })
}

// Release says that the command ended, or needs no connection: what is in the run goes on
// without this pipe.
func (r *Run) Release() {
	r.once.Do(func() {
		r.mu.Lock()
		defer r.mu.Unlock()
		for _, j := range r.jobs {
			_ = j.LetGo()
		}
	})
}

// stop ends every program in the run.
func (r *Run) stop() error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, j := range r.jobs {
		if err := j.Kill(); err != nil {
			return err
		}
	}
	return nil
}

// look brings the record up to date with the run's jobs, and ends the run when no program is
// left in them.
func (r *Run) look() {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.empty || len(r.jobs) == 0 {
		return
	}
	var pids []uint32
	for _, j := range r.jobs {
		in, err := j.Pids()
		if err != nil {
			log.Printf("run %s: %v", r.id, err)
			return
		}
		pids = append(pids, in...)
	}
	if len(pids) == 0 {
		r.empty = true
		go r.end()
		return
	}
	all, err := processes()
	if err != nil {
		log.Printf("run %s: %v", r.id, err)
		return
	}
	r.saw(pids, all)
}

// saw notes the programs with these ids as the run's, and the command's exit code once it has
// one. That a program ended is not written down by itself: who reads the record sees it.
func (r *Run) saw(pids []uint32, all map[uint32]process) {
	var members []member
	exit := r.exit()
	news := (exit == nil) != (r.record.Exit == nil)
	for _, pid := range pids {
		if p, runs := all[pid]; runs {
			members = append(members, p.member)
			news = news || !slices.Contains(r.record.Members, p.member)
		}
	}
	if !news {
		return
	}
	r.record.Members, r.record.Exit = members, exit
	close(r.changed)
	r.changed = make(chan struct{})
	r.save()
}

// exit is the command's exit code; nil while it runs, or when it ended unseen.
func (r *Run) exit() *uint32 {
	var code uint32
	if r.command == 0 || windows.GetExitCodeProcess(r.command, &code) != nil {
		return r.record.Exit
	}
	if code == stillActive { // or it ended with just that code
		if got, _ := windows.WaitForSingleObject(r.command, 0); got != windows.WAIT_OBJECT_0 {
			return nil
		}
	}
	return &code
}
