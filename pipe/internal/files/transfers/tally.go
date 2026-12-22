package transfers

import (
	"regexp"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
)

const (
	// each is how many files a session reports one by one; those after them are one event, so
	// a folder of thousands does not flood the hub's log.
	each = 50
	// pathMax keeps an event within the hub's 2,000 characters, even if each of the path's
	// characters takes two in JSON.
	pathMax = 900
)

// partName is the ending of the name a client writes a file under until all of it arrived
// (docs/protocol.md): the file is reported by the name it is for.
var partName = regexp.MustCompile(`(\.[0-9a-f]{8})?\.meshless-part$`)

// tally reports the files of one session.
type tally struct {
	report event.Report
	files  int // moved so far
	more   int // of them, those only counted
	size   uint64
}

// moved takes one file; cut: it ended before the client closed it, so it may not be whole.
func (t *tally) moved(f *file, cut bool) {
	if t.files++; t.files > each {
		t.more++
		t.size += f.size
		return
	}
	name := event.FileSent
	if f.received {
		name = event.FileReceived
	}
	detail := event.Detail{"path": shorten(partName.ReplaceAllString(f.path, "")), "size": f.size}
	if cut {
		detail["cut"] = true
	}
	t.report(name, detail)
}

func (t *tally) end() {
	if t.more > 0 {
		t.report(event.FilesMore, event.Detail{"files": t.more, "size": t.size})
	}
}

// shorten keeps the end of a path too long to report, which names the file.
func shorten(path string) string {
	if r := []rune(path); len(r) > pathMax {
		return "..." + string(r[len(r)-pathMax:])
	}
	return path
}
