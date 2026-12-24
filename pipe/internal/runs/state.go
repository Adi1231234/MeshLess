package runs

import (
	"io"
	"os"
	"strings"
)

// tail is how many characters of a run's log an answer carries.
const tail = 4000

// Program is a program of a run that still runs.
type Program struct {
	Pid  uint32 `json:"pid"`
	Name string `json:"name"`
}

// State is what is told of a run (docs/protocol.md).
type State struct {
	Over     bool      `json:"over"`
	Exit     *uint32   `json:"exit"`
	Programs []Program `json:"programs,omitempty"`
	Log      string    `json:"log,omitempty"` // the path, for a run whose output went to a file
	Tail     string    `json:"tail,omitempty"`
}

// state is what the files say of the run id whose record is r.
func (f folder) state(id string, r record) State {
	s := State{Over: r.Ended != nil, Exit: r.Exit}
	if end, err := lastOf(f.log(id)); err == nil {
		s.Log, s.Tail = f.log(id), end
	}
	return s
}

// lastOf reads the end of a text file.
func lastOf(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	about, err := f.Stat()
	if err != nil {
		return "", err
	}
	const widest = 4 // bytes of a character
	from := max(0, about.Size()-tail*widest)
	data, err := io.ReadAll(io.NewSectionReader(f, from, tail*widest))
	if err != nil {
		return "", err
	}
	text := []rune(strings.ToValidUTF8(string(data), "\uFFFD"))
	return string(text[max(0, len(text)-tail):]), nil
}
