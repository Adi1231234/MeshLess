package screen

import (
	"bufio"
	"image"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/clipboard"
	"github.com/Adi1231234/MeshLess/pipe/internal/screen/layout"
)

// sender is the only writer to the viewer. It sends what changed when the viewer asks
// (FramebufferUpdateRequest) or, once the viewer turned continuous updates on, as soon as the
// screen changes. It asks the source for a new look only after the last update was written,
// and the bridge takes an update only while little waits to go out (bridge.Live), so a slow
// link gets the newest screen and never a queue of old ones.
type sender struct {
	w          *bufio.Writer
	shown      *image.RGBA // what the viewer has
	size       image.Point // the size the viewer has
	resizable  bool
	copyRect   bool
	pointers   bool    // the viewer draws the pointer: its shape is sent when it changes
	positions  bool    // and is told where the PC's pointer is
	pointer    *cursor // the pointer's shape, sent again with every whole screen
	continuous bool    // the viewer turned continuous updates on
	announced  bool    // EndOfContinuousUpdates was sent to say they are supported
	waiting    bool    // a FramebufferUpdateRequest to answer
	clipboard  bool    // the viewer speaks the extended clipboard
	notifies   bool    // and takes Notify: told when the PC's clipboard changes
	pcText     string  // the PC's clipboard text, as last known
	quality    quality
	pace       pacer
	views
}

// newSender sends to w, the viewer seeing all of l's monitors; cpu reads the CPU time the
// process has used.
func newSender(w *bufio.Writer, l layout.Layout, cpu func() time.Duration) *sender {
	b := l.Bounds()
	s := &sender{w: w, size: b.Size(), notifies: true, quality: newQuality(), pace: newPacer(cpu, time.Now())}
	s.layout, s.choice, s.picks = l, layout.All, make(chan pick, 1)
	s.origin.Store(&b.Min)
	return s
}

// run serves until controls closes. ready asks the source for the next frame; one ask is
// outstanding at most, made once the pacer allows, and its frame is taken only while an update
// may be sent. copies are the changes of the PC's clipboard.
func (s *sender) run(controls <-chan message, frames <-chan frame, ready chan<- struct{},
	copies <-chan clipboard.Change) error {
	asked := false
	for {
		var next <-chan frame
		var settled, paced <-chan time.Time
		if s.continuous || s.waiting || len(s.pending) > 0 {
			if !asked {
				paced = s.ask(ready)
				asked = paced == nil
			}
			next, settled = frames, s.quality.settle.C
		}
		var err error
		select {
		case m, open := <-controls:
			if !open {
				return nil
			}
			err = s.control(m)
		case f := <-next:
			asked, s.pace.taken = false, time.Now()
			err = s.show(f)
		case <-settled:
			err = s.send(update{rects: s.quality.blurred(s.shown.Rect), quality: stillQuality})
		case <-paced: // the next turn asks
		case c := <-copies:
			err = s.copied(c)
		}
		if err != nil {
			return err
		}
	}
}

// ask asks the source for a frame if the pacer allows it now, and otherwise returns when to
// try again.
func (s *sender) ask(ready chan<- struct{}) <-chan time.Time {
	if d := s.pace.wait(time.Now()); d > 0 {
		return time.After(d)
	}
	ready <- struct{}{}
	return nil
}

func everyTile(image.Rectangle) bool { return true }

// whole is an update of everything the viewer has, as if it had nothing.
func (s *sender) whole(resized bool) update {
	u := update{resized: resized, rects: tileRuns(s.shown.Rect, everyTile), quality: stillQuality}
	if s.pointers {
		u.pointer = s.pointer
	}
	return u
}

// show sends what changed between the viewer's screen and f.
func (s *sender) show(f frame) error {
	err := s.follow(f)
	var u update
	if err == nil {
		u, err = s.take(f)
	}
	close(f.done)
	if f.pointer != nil {
		s.pointer = f.pointer
		if s.pointers {
			u.pointer = f.pointer
		}
	}
	if s.positions {
		u.place = f.place
	}
	if err != nil || u.empty() {
		return err
	}
	u.quality = s.quality.choose(u.rects, s.size, time.Now())
	return s.send(u)
}

func (s *sender) send(u update) error {
	if u.empty() {
		return nil
	}
	if err := writeUpdate(s.w, s.shown, u); err != nil {
		return err
	}
	s.waiting = false
	s.quality.sent(u, time.Now())
	return nil
}
