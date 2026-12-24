package runs

import (
	"errors"
	"fmt"
	"io/fs"
	"log"
	"os"
	"sync"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/job"
)

// errNone answers for the nil Registry of a pipe whose folder of runs could not be opened.
var errNone = errors.New("this PC cannot follow runs now: its pipe.log says why")

// Registry holds the runs that are not over. Those that are over are only on disk.
type Registry struct {
	files folder
	port  *job.Port

	mu      sync.Mutex // a Run's mu is not waited for while it is held
	live    map[string]*Run
	byKey   map[uintptr]*Run
	lastKey uintptr
	cleaned time.Time
}

// Open takes up the runs whose records in dir say that they are not over, and follows them.
func Open(dir string) (*Registry, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	port, err := job.NewPort()
	if err != nil {
		return nil, err
	}
	r := &Registry{files: folder(dir), port: port, live: map[string]*Run{}, byKey: map[uintptr]*Run{}}
	go r.listen()
	for _, id := range r.files.unfinished() {
		if _, _, err := r.find(id); err != nil { // tried again whenever it is asked about
			log.Printf("run %s: not taken up yet: %v", id, err)
		}
	}
	return r, nil
}

// listen looks at a run whenever a program in it starts or ends. Events that are there already
// are taken together, so a run that starts many programs at once is looked at only once.
func (r *Registry) listen() {
	for {
		key, err := r.port.Next(true)
		if err != nil {
			log.Printf("runs: no longer followed: %v", err)
			return
		}
		keys := map[uintptr]bool{}
		for ; err == nil; key, err = r.port.Next(false) {
			keys[key] = true
		}
		for key := range keys {
			r.mu.Lock()
			run := r.byKey[key]
			r.mu.Unlock()
			if run != nil {
				run.look()
			}
		}
	}
}

// reserve makes a run of an id that was never used.
func (r *Registry) reserve(id string) (*Run, error) {
	if r == nil {
		return nil, errNone
	}
	if !idForm.MatchString(id) {
		return nil, ErrID
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	_, live := r.live[id]
	if _, err := os.Stat(r.files.record(id)); live || !errors.Is(err, fs.ErrNotExist) {
		return nil, fmt.Errorf("the run id %s was used already", id)
	}
	return r.add(id), nil
}

// add makes a run and hears its events. The caller holds mu.
func (r *Registry) add(id string) *Run {
	r.lastKey++
	run := &Run{id: id, key: r.lastKey, reg: r, done: make(chan struct{}), changed: make(chan struct{})}
	r.live[id], r.byKey[run.key] = run, run
	return run
}

// remove forgets a run that is over, or that did not start, and then tells who waits for it.
func (r *Registry) remove(run *Run) {
	r.mu.Lock()
	delete(r.live, run.id)
	delete(r.byKey, run.key)
	r.mu.Unlock()
	close(run.done)
}
