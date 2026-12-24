// Package runs follows a command that carries a run id until the last program it started has
// ended, also after the command and its connection ended and after this program was replaced
// (docs/protocol.md, "Runs").
package runs

import (
	"bytes"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"time"

	"github.com/natefinch/atomic"
)

var (
	// ErrUnknown is the answer about an id this PC has no record of. It never means "over".
	ErrUnknown = errors.New("no run with this id on this PC")
	// ErrID is the answer to an id that cannot name a run.
	ErrID = errors.New("a run id is 1 to 64 lower-case letters, digits and dashes")

	idForm = regexp.MustCompile(`^[a-z0-9-]{1,64}$`)
)

// member is a program of a run. Windows gives a process id away again, but never with the same
// time of creation.
type member struct {
	Pid  uint32 `json:"pid"`
	Born int64  `json:"born"`
}

// record is what is known of a run, in a file, so that a new pipe can take it up.
type record struct {
	Boot    int64      `json:"boot"` // which start of the PC (processes_windows.go)
	Command member     `json:"command"`
	Members []member   `json:"members"` // those running when the last of them was seen to start
	Exit    *uint32    `json:"exit"`    // the command's, once it has ended and was seen to
	Ended   *time.Time `json:"ended"`   // when the last program was gone
}

// folder is where the records and logs are.
type folder string

// record and log name a run's files. The prefix keeps an id such as "con" from naming a device.
func (f folder) record(id string) string { return filepath.Join(string(f), "run-"+id+".json") }
func (f folder) log(id string) string    { return filepath.Join(string(f), "run-"+id+".log") }

func (f folder) save(id string, r record) error {
	data, err := json.Marshal(r)
	if err != nil {
		return err
	}
	return atomic.WriteFile(f.record(id), bytes.NewReader(data))
}

func (f folder) load(id string) (record, error) {
	var r record
	data, err := os.ReadFile(f.record(id))
	if errors.Is(err, fs.ErrNotExist) {
		return r, ErrUnknown
	}
	if err == nil {
		err = json.Unmarshal(data, &r)
	}
	return r, err
}
