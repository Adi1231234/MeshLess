package runs

import (
	"os"
	"path/filepath"
	"strings"
	"time"
)

// keep is how long the record and the log of a run that is over stay.
const keep = 7 * 24 * time.Hour

// unfinished are the runs whose records do not say that they are over.
func (f folder) unfinished() []string {
	var ids []string
	for _, name := range f.names() {
		id, isRecord := strings.CutSuffix(name, ".json")
		if !isRecord {
			continue
		}
		if r, err := f.load(id); err == nil && r.Ended == nil {
			ids = append(ids, id)
		}
	}
	return ids
}

// removeOld deletes what was not written to for keep, except what belongs to a run that is not
// over or that ended later than that.
func (f folder) removeOld(now time.Time) {
	for _, name := range f.names() {
		path := filepath.Join(string(f), "run-"+name)
		if about, err := os.Stat(path); err != nil || now.Sub(about.ModTime()) < keep {
			continue
		}
		id := strings.TrimSuffix(name, filepath.Ext(name))
		if r, err := f.load(id); err == nil && (r.Ended == nil || now.Sub(*r.Ended) < keep) {
			continue
		}
		_ = os.Remove(path) // refused while something still has it open; then the next time
	}
}

// names are the files here, without the prefix all of them have.
func (f folder) names() []string {
	entries, _ := os.ReadDir(string(f))
	names := make([]string, 0, len(entries))
	for _, e := range entries {
		if name, ours := strings.CutPrefix(e.Name(), "run-"); ours {
			names = append(names, name)
		}
	}
	return names
}
