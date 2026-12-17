package clipboard

import (
	"errors"
	"runtime"
	"time"

	"github.com/lxn/win"
)

// setWait bounds how long Set waits for the clipboard's thread.
const setWait = 2 * time.Second

var (
	errNotShowing = errors.New("the secure desktop is showing: the clipboard is left alone")
	errTooLong    = errors.New("the text is longer than the clipboard shares")
	errNoAnswer   = errors.New("the clipboard's thread did not answer")
)

// Watcher is the clipboard of the session the helper runs in. A message-only window of its own
// is told of every change (AddClipboardFormatListener, a push from Windows rather than a look
// every so often), and it is also the window that owns what Set puts there.
type Watcher struct {
	desk    Desktop
	hwnd    win.HWND
	changes chan Change
	sets    chan set
	last    string // the text set or reported last, so neither is reported again
}

type set struct {
	text string
	done chan error
}

// Watch starts the watcher on a thread of its own, on the person's desktop.
func Watch(desk Desktop) (*Watcher, error) {
	w := &Watcher{desk: desk, changes: make(chan Change, 1), sets: make(chan set, 8)}
	started := make(chan error, 1)
	go w.run(started)
	if err := <-started; err != nil {
		return nil, err
	}
	return w, nil
}

// Changes gives the latest change of the clipboard; one waits at most, the newest.
func (w *Watcher) Changes() <-chan Change { return w.changes }

// Set puts text on the clipboard, unless the secure desktop is showing (the lock or UAC screen:
// nothing there is the person's to paste into).
func (w *Watcher) Set(text string) error {
	s := set{text: text, done: make(chan error, 1)}
	w.sets <- s
	win.PostMessage(w.hwnd, wmSet, 0, 0)
	select {
	case err := <-s.done:
		return err
	case <-time.After(setWait):
		return errNoAnswer
	}
}

// run serves the window's messages. A window belongs to the thread that made it, and only a
// thread with no window yet may move to another desktop, so the thread is the watcher's alone.
func (w *Watcher) run(started chan<- error) {
	runtime.LockOSThread()
	err := w.desk.Attach()
	if err == nil {
		w.hwnd, err = newWindow(w.proc)
	}
	if err == nil && !win.AddClipboardFormatListener(w.hwnd) {
		err = errors.New("AddClipboardFormatListener failed")
	}
	started <- err
	if err != nil {
		return
	}
	w.changed(true)
	var m win.MSG
	for win.GetMessage(&m, 0, 0, 0) > 0 {
		win.DispatchMessage(&m)
	}
}

// changed reports the clipboard's text after Windows said it changed.
func (w *Watcher) changed(quiet bool) {
	if !w.desk.Showing() {
		return
	}
	text, ours := "", isOurs(w.hwnd)
	if ours {
		text = w.last
	} else if t, err := readText(w.hwnd); err == nil {
		text = t
	} else {
		return // held by another program past the retries: the next change brings it
	}
	quiet = quiet || ours || text == w.last
	w.last = text
	select { // the newest change replaces one not yet taken
	case <-w.changes:
	default:
	}
	w.changes <- Change{Text: text, Quiet: quiet}
}

// serveSets carries out every Set waiting, on the window's thread.
func (w *Watcher) serveSets() {
	for {
		select {
		case s := <-w.sets:
			s.done <- w.set(s.text)
		default:
			return
		}
	}
}

func (w *Watcher) set(text string) error {
	switch {
	case !w.desk.Showing():
		return errNotShowing
	case len(text) > MaxText:
		return errTooLong
	}
	if err := writeText(w.hwnd, text); err != nil {
		return err
	}
	w.last = text
	return nil
}
