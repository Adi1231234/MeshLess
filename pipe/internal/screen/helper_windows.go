package screen

import (
	"bufio"
	"errors"
	"fmt"
	"image"
	"io"
	"os"
	"runtime"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/clipboard"
	"github.com/Adi1231234/MeshLess/pipe/internal/screen/input"
	"github.com/Adi1231234/MeshLess/pipe/internal/screen/layout"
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
	l := layout.Current()
	if l == nil { // as on no desktop: the primary screen
		l = layout.Layout{{ID: 1, Rect: image.Rectangle{Max: image.Pt(screenSize())}}}
	}
	size := l.Bounds().Size()
	name, _ := os.Hostname()
	if err := handshake(r, w, size.X, size.Y, name); err != nil {
		return err
	}
	messages, controls := make(chan message, 64), make(chan message, 64)
	ready, frames, failed := make(chan struct{}, 1), make(chan frame), make(chan error, 1)
	go func() {
		if err := readMessages(r, messages); !errors.Is(err, io.EOF) {
			fmt.Fprintf(os.Stderr, "viewer: %v\n", err) // logged by the service
		}
	}()
	clip, copies := watchClipboard()
	send := newSender(w, l, processCPU)
	place := &pointerPlace{read: pointerAt}
	go watchScreen(l, ready, send.picks, frames, place)
	go func() { failed <- send.run(controls, frames, ready, copies) }()
	v := viewer{desk: &d, in: input.New(func() { fmt.Fprintln(os.Stderr, "sas") }), clip: clip,
		origin: &send.origin, place: place}
	defer v.letGo()
	return v.serve(messages, controls, failed)
}

// watchClipboard watches the person's clipboard; without it the screen works on, unshared.
func watchClipboard() (*clipboard.Watcher, <-chan clipboard.Change) {
	clip, err := clipboard.Watch(clipboard.Desktop{Attach: attachUserDesktop, Showing: userDesktopShowing})
	if err != nil {
		fmt.Fprintf(os.Stderr, "clipboard: %v\n", err) // logged by the service
		return nil, nil
	}
	return clip, clip.Changes()
}
