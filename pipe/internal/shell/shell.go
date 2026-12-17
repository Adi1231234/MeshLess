// Package shell serves the site's "shell" data channel: PowerShell in a pseudo console
// (ConPTY, charmbracelet/x/conpty), as the service's own account (SYSTEM). The PC sends the
// console's output as it comes, VT sequences included, for a terminal such as xterm.js to draw.
// Each message from the site is one frame, as in ttyd: "0" and keystrokes, or "1" and
// {"columns":C,"rows":R} to resize (docs/protocol.md).
package shell

import (
	"encoding/json"
	"io"
	"log"
)

// pty is the pseudo console: what the shell writes comes out of Read, Write types.
type pty interface {
	io.ReadWriter
	Resize(columns, rows int) error
}

// term is the channel's end of a shell: Read is its output, each Write one frame from the site.
type term struct {
	pty
	stop func() error // ends the shell and frees the console
}

type size struct {
	Columns int `json:"columns"`
	Rows    int `json:"rows"`
}

// Write takes one frame. A frame it does not know is skipped, so a newer site still works.
func (t term) Write(frame []byte) (int, error) {
	if len(frame) == 0 {
		return 0, nil
	}
	switch frame[0] {
	case '0':
		if _, err := t.pty.Write(frame[1:]); err != nil {
			return 0, err
		}
	case '1':
		var s size
		if json.Unmarshal(frame[1:], &s) == nil && fits(s.Columns) && fits(s.Rows) {
			if err := t.pty.Resize(s.Columns, s.Rows); err != nil {
				log.Printf("shell: %v", err)
			}
		}
	}
	return len(frame), nil
}

func (t term) Close() error { return t.stop() }

// fits says whether n is a size a console takes (a Windows COORD is 16 bits).
func fits(n int) bool { return n >= 1 && n <= 32767 }
