package runs

import (
	"context"
	"strings"
	"time"
)

// Wait answers when the run id is over. With now it answers at once, unless the run is just
// ending: nothing of it runs any more but the console that Windows closes by itself.
func (r *Registry) Wait(ctx context.Context, id string, now bool) (State, error) {
	if !idForm.MatchString(id) {
		return State{}, ErrID
	}
	for {
		run, rec, err := r.find(id)
		if err != nil {
			return State{}, err
		}
		if run == nil {
			return r.files.state(id, rec), nil
		}
		var ending <-chan struct{}
		if now {
			var s State
			if s, ending, err = run.now(); ending == nil {
				return s, err
			}
		} else {
			run.look() // Windows does not promise to deliver every event
		}
		select {
		case <-ctx.Done():
			return State{}, ctx.Err()
		case <-ending: // or something new started after all
			continue
		case <-run.done:
		}
		if run.record.Ended != nil { // nothing changes the record any more
			return r.files.state(id, run.record), nil
		} // else it never started, or could not be taken up: ask again to learn which
	}
}

// Stop ends every program in the run id, and answers as Wait does once they are gone.
func (r *Registry) Stop(ctx context.Context, id string) (State, error) {
	if idForm.MatchString(id) {
		if run, _, err := r.find(id); err != nil {
			return State{}, err
		} else if run != nil {
			if err := run.stop(); err != nil {
				return State{}, err
			}
		}
	}
	return r.Wait(ctx, id, false)
}

// now is the run's state while a program in it runs. When none is seen it is ending, and that
// channel closes as soon as the run changes.
func (r *Run) now() (s State, ending <-chan struct{}, err error) {
	r.look()
	r.mu.Lock()
	defer r.mu.Unlock()
	all, err := processes()
	if err != nil {
		return s, nil, err
	}
	var left []Program
	for _, m := range r.record.Members {
		p, runs := all[m.Pid]
		ended := !runs || p.Born != m.Born || m == r.record.Command && r.record.Exit != nil
		if !ended && !strings.EqualFold(p.Name, "conhost.exe") {
			left = append(left, Program{Pid: m.Pid, Name: p.Name})
		}
	}
	if r.empty || len(left) == 0 {
		return s, r.changed, nil
	}
	s = r.reg.files.state(r.id, r.record)
	s.Programs = left
	return s, nil, nil
}

// clean removes what runs of long ago left, at most once a day and only when a run starts.
func (r *Registry) clean() {
	r.mu.Lock()
	due := time.Since(r.cleaned) > 24*time.Hour
	if due {
		r.cleaned = time.Now()
	}
	r.mu.Unlock()
	if due {
		r.files.removeOld(time.Now())
	}
}
