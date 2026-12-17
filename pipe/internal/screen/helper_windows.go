package screen

import (
	"bufio"
	"fmt"
	"image"
	"os"
	"runtime"
	"time"
)

// frameInterval is how often the screen is compared while the viewer waits for a change.
// GDI capture has no change notification, so this is the one place the helper looks on a timer,
// and only while a viewer is connected.
const frameInterval = 100 * time.Millisecond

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
	messages := make(chan message, 64)
	go func() { _ = readMessages(r, messages) }()
	v := viewer{w: w, desk: &d, size: image.Pt(width, height), in: input{held: modifiers{},
		sendSAS: func() { fmt.Fprintln(os.Stderr, "sas") }}}
	defer v.letGo()
	return v.serve(messages)
}

type viewer struct {
	w         *bufio.Writer
	desk      *desk
	in        input
	prev      *image.RGBA
	size      image.Point // the screen size the viewer has
	waiting   bool        // the viewer asked for an update that has not been sent
	resizable bool
	pointers  bool // the viewer draws the pointer: its shape is sent when it changes
	pointer   pointerWatch
}

func (v *viewer) serve(messages <-chan message) error {
	tick := time.NewTicker(frameInterval)
	defer tick.Stop()
	for {
		now := false // a whole screen is sent at once; changes at most once a tick
		select {
		case m, open := <-messages:
			if !open {
				return nil // the viewer left
			}
			v.handle(m)
			now = m.kind == msgUpdate && !m.incremental
		case <-tick.C:
			now = v.waiting
		}
		if now {
			if err := v.sendChanges(); err != nil {
				return err
			}
		}
	}
}

func (v *viewer) handle(m message) {
	switch m.kind {
	case msgEncodings:
		v.resizable, v.pointers = m.resizable, m.pointers
		if m.keycodes {
			_ = writeQEMUKeysAck(v.w) // a broken channel shows at the next update
		}
	case msgUpdate:
		v.waiting = true
		if !m.incremental {
			v.prev = nil
		}
	case msgKey:
		v.desk.follow()
		v.in.key(m)
	case msgPointer:
		v.desk.follow()
		w, h := screenSize()
		v.in.pointer(m, w, h)
	}
}

// sendChanges answers the pending request once something on the screen differs.
func (v *viewer) sendChanges() error {
	if v.desk.follow() {
		v.prev = nil // another desktop: send it whole
	}
	img, err := v.desk.capture()
	if err != nil {
		return nil // e.g. mid-switch: the next tick tries again
	}
	resized := img.Bounds().Size() != v.size
	if resized && !v.resizable {
		return fmt.Errorf("the screen size changed and the viewer cannot follow")
	}
	v.size = img.Bounds().Size()
	var pointer *cursor
	if v.pointers {
		pointer = v.pointer.changed(v.prev == nil)
	}
	rects := changed(v.prev, img)
	if len(rects) == 0 && pointer == nil {
		return nil
	}
	v.prev, v.waiting = img, false
	return writeUpdate(v.w, img, rects, resized, pointer)
}
