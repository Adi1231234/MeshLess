package screen

import (
	"bufio"
	"image"
	"time"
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
	pointer    *cursor // the pointer's shape, sent again with every whole screen
	continuous bool    // the viewer turned continuous updates on
	announced  bool    // EndOfContinuousUpdates was sent to say they are supported
	waiting    bool    // a FramebufferUpdateRequest to answer
	quality    quality
}

func newSender(w *bufio.Writer, size image.Point) *sender {
	return &sender{w: w, size: size, quality: newQuality()}
}

// run serves until controls closes. ready asks the source for the next frame; one ask is
// outstanding at most, and its frame is taken only while an update may be sent.
func (s *sender) run(controls <-chan message, frames <-chan frame, ready chan<- struct{}) error {
	asked := false
	for {
		var next <-chan frame
		var settled <-chan time.Time
		if s.continuous || s.waiting {
			if !asked {
				ready <- struct{}{}
				asked = true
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
			asked = false
			err = s.show(f)
		case <-settled:
			err = s.send(update{rects: s.quality.blurred(s.shown.Rect), quality: stillQuality})
		}
		if err != nil {
			return err
		}
	}
}

func (s *sender) control(m message) error {
	switch m.kind {
	case msgEncodings:
		s.resizable, s.copyRect, s.pointers = m.resizable, m.copyRect, m.pointers
		if m.keycodes {
			if err := writeQEMUKeysAck(s.w); err != nil {
				return err
			}
		}
		if m.continuous && !s.announced { // the spec's way to say the server supports them
			s.announced = true
			return writeEndOfContinuous(s.w)
		}
	case msgContinuous:
		s.continuous = m.enable
		if !m.enable {
			return writeEndOfContinuous(s.w)
		}
	case msgUpdate:
		if !m.incremental && s.shown != nil {
			return s.send(s.whole(false))
		}
		s.waiting = s.waiting || !s.continuous // incremental requests are ignored meanwhile
	}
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
	u, err := s.take(f)
	close(f.done)
	if f.pointer != nil {
		s.pointer = f.pointer
		if s.pointers {
			u.pointer = f.pointer
		}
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
