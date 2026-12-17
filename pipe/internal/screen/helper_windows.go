package screen

import (
	"bufio"
	"errors"
	"fmt"
	"image"
	"io"
	"os"
	"runtime"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/input"
)

// RunHelper serves one viewer on stdin and stdout until the viewer leaves. It must run as
// SYSTEM in the console session to reach the UAC and sign-in screens. Ctrl+Alt+Del is asked of
// the service by the line "sas" on stderr.
func RunHelper() error {
	runtime.LockOSThread() // the desktop this thread attaches to stays with it
	if err := joinInteractiveStation(); err != nil {
		return fmt.Errorf("window station: %w", err)
	}
	var d desk
	d.follow()
	r, w := bufio.NewReader(os.Stdin), bufio.NewWriter(os.Stdout)
	width, height := screenSize()
	name, _ := os.Hostname()
	if err := handshake(r, w, width, height, name); err != nil {
		return err
	}
	messages, controls := make(chan message, 64), make(chan message, 64)
	ready, frames, failed := make(chan struct{}, 1), make(chan frame), make(chan error, 1)
	go func() {
		if err := readMessages(r, messages); !errors.Is(err, io.EOF) {
			fmt.Fprintf(os.Stderr, "viewer: %v\n", err) // logged by the service
		}
	}()
	go watchScreen(ready, frames)
	send := newSender(w, image.Pt(width, height), processCPU)
	go func() { failed <- send.run(controls, frames, ready) }()
	v := viewer{desk: &d, in: input.New(func() { fmt.Fprintln(os.Stderr, "sas") })}
	defer v.letGo()
	return v.serve(messages, controls, failed)
}

// viewer types and clicks for the viewer on the thread that follows the input desktop.
type viewer struct {
	desk *desk
	in   *input.Injector
}

// serve acts on the viewer's keys and pointer and passes every other message to the sender,
// whose writing to a slow link then never holds up input.
func (v *viewer) serve(messages <-chan message, controls chan<- message, failed <-chan error) error {
	defer close(controls)
	for {
		select {
		case err := <-failed:
			return err
		case m, open := <-messages:
			if !open {
				return nil // the viewer left
			}
			if v.handle(m) {
				continue
			}
			select {
			case controls <- m:
			case err := <-failed:
				return err
			}
		}
	}
}

// handle acts on input and reports whether m was input.
func (v *viewer) handle(m message) bool {
	switch m.kind {
	case msgKey:
		v.desk.follow()
		v.in.Key(m.down, m.keysym, m.keycode)
	case msgPointer:
		v.desk.follow()
		w, h := screenSize()
		v.in.Pointer(m.buttons, m.x, m.y, w, h)
	default:
		return false
	}
	return true
}

// letGo lets go of every key and button the viewer left down, on the desktop showing now.
func (v *viewer) letGo() {
	v.desk.follow()
	v.in.ReleaseAll()
}
