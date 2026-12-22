package screen

import (
	"fmt"
	"image"
	"os"
	"sync/atomic"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/clipboard"
	"github.com/Adi1231234/MeshLess/pipe/internal/screen/input"
)

// viewer types and clicks for the viewer on the thread that follows the input desktop, and puts
// the viewer's clipboard text on the PC's clipboard before any input that came after it.
type viewer struct {
	desk *desk
	in   *input.Injector
	clip *clipboard.Watcher // nil when the clipboard could not be watched
	gate pasteGate
	// origin is the top left of the view on the virtual desktop, which the viewer's pointer
	// positions are relative to.
	origin *atomic.Pointer[image.Point]
	place  *pointerPlace
}

// serve acts on the viewer's input and clipboard text and passes every other message to the
// sender, whose writing to a slow link then never holds up input.
func (v *viewer) serve(messages <-chan message, controls chan<- message, failed <-chan error) error {
	defer close(controls)
	for {
		select {
		case err := <-failed:
			return err
		case <-v.gate.expired():
			v.replay()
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

// handle acts on input and on the viewer's clipboard text, and reports whether m was either.
func (v *viewer) handle(m message) bool {
	switch {
	case m.kind == msgKey || m.kind == msgPointer:
		if v.gate.shut() {
			v.gate.hold(m)
		} else {
			v.input(m)
		}
	case m.kind == msgClipboard && m.clip.Action == clipboard.Provide:
		v.paste(m.clip.Content)
	case m.kind == msgClipboard && m.clip.Action == clipboard.Notify && m.clip.Text && v.clip != nil:
		v.gate.announced()
		return false // and the sender asks for the text
	default:
		return false
	}
	return true
}

func (v *viewer) input(m message) {
	v.desk.follow()
	if m.kind == msgKey {
		v.in.Key(m.down, m.keysym, m.keycode)
		return
	}
	v.place.byViewer(func() { v.in.Pointer(m.buttons, v.origin.Load().Add(image.Pt(m.x, m.y))) })
}

// paste puts the viewer's text on the PC's clipboard, then lets through the input held for it.
func (v *viewer) paste(text string) {
	if v.clip != nil {
		if err := v.clip.Set(text); err != nil {
			fmt.Fprintf(os.Stderr, "clipboard: %v\n", err) // logged by the service
		}
	}
	if v.gate.arrived() {
		v.replay()
	}
}

// replay acts on the input the gate held, in order.
func (v *viewer) replay() {
	for _, m := range v.gate.open() {
		v.input(m)
	}
}

// letGo lets go of every key and button the viewer left down, on the desktop showing now. Input
// still held for a paste is dropped: the viewer that sent it is gone.
func (v *viewer) letGo() {
	v.gate.open()
	v.desk.follow()
	v.in.ReleaseAll()
}
