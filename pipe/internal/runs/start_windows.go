package runs

import (
	"os"
	"os/exec"

	"github.com/Adi1231234/MeshLess/pipe/internal/job"
)

// Start starts cmd as the run id. Until Release it ends with this program, as any command does.
func (r *Registry) Start(cmd *exec.Cmd, id string) (*Run, error) {
	run, err := r.reserve(id)
	if err != nil {
		return nil, err
	}
	go r.clean()
	run.mu.Lock() // its first events wait until all of it is known
	defer run.mu.Unlock()
	if err := job.Launch(cmd, run.begin); err != nil {
		run.letGo()
		_ = os.Remove(r.files.record(id))
		r.remove(run)
		return nil, err
	}
	return run, nil
}

// begin takes the command, which does not run yet, into the run. The record is written before
// the command can start anything, so that a new pipe finds all of it.
func (r *Run) begin(pid uint32) error {
	all, err := processes()
	if err != nil {
		return err
	}
	command := all[pid].member
	r.record = record{Boot: all[system].Born, Command: command, Members: []member{command}}
	if err := r.join(command, true); err != nil {
		return err
	}
	r.save()
	return nil
}

// Detach starts cmd as the run id with its output going to a file, and lets it go on by itself.
// It returns the file's path. The command gets a handle that can only add to the file: one that
// runs as the signed-in user has no other way to it.
func (r *Registry) Detach(cmd *exec.Cmd, id string) (path string, err error) {
	if r == nil {
		return "", errNone
	}
	if !idForm.MatchString(id) {
		return "", ErrID
	}
	path = r.files.log(id)
	out, err := newLog(path)
	if err != nil {
		return "", err
	}
	defer out.Close() // the command has its own handle
	cmd.Stdout, cmd.Stderr = out, out
	run, err := r.Start(cmd, id)
	if err != nil {
		_ = out.Close()
		_ = os.Remove(path)
		return "", err
	}
	run.Release()
	return path, nil
}
