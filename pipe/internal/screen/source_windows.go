package screen

import (
	"fmt"
	"image"
	"os"
	"runtime"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/dup"
)

const (
	// gdiInterval: GDI has no change notification, so without Desktop Duplication the screen is
	// looked at no more often than this.
	gdiInterval = 100 * time.Millisecond
	// dupWait bounds one wait for a change, so a desktop switch is noticed even if Windows did
	// not end the duplication for it.
	dupWait = time.Second
)

// watchScreen sends a frame each time the sender asks on ready, as soon as the screen differs
// from the last frame. It keeps its own OS thread, attached to whichever desktop has the input.
func watchScreen(ready <-chan struct{}, frames chan<- frame) {
	runtime.LockOSThread()
	var s source
	for range ready {
		f := s.next()
		f.done = make(chan struct{})
		frames <- f
		<-f.done // the sender has read the picture, which the next look overwrites
	}
}

// source takes the screen with Desktop Duplication, or with GDI where that is not available
// (e.g. a rotated screen, or no graphics driver): then it tries again only once the desktop or
// the screen size changes.
type source struct {
	desk     desk
	switched bool // to another desktop since the last look
	dup      *dup.Duplicator
	fresh    bool // dup has not given a picture yet
	noDup    bool
	gdiAt    time.Time
	gdiFor   image.Point // the screen size GDI was chosen for
	pointer  pointerWatch
}

// next returns once the picture or the pointer's shape changed.
func (s *source) next() frame {
	for {
		f := s.look()
		f.pointer = s.pointer.changed(s.switched)
		s.switched = false
		if f.img != nil || f.pointer != nil {
			return f
		}
	}
}

// look waits for one change on the screen; the frame has no picture if the time ran out or
// only the pointer moved.
func (s *source) look() frame {
	if s.desk.follow() {
		s.switched = true
		s.reset() // a duplication belongs to the desktop it was made on
	}
	if s.dup == nil && !s.noDup {
		s.open()
	}
	if s.dup == nil {
		img, _ := s.gdi() // nil e.g. mid-switch
		return frame{img: img}
	}
	img, moves, changed, err := s.dup.Next(dupWait)
	switch {
	case err != nil && s.fresh: // it failed at once: no use opening another right away
		s.useGDI(err)
	case err != nil: // the desktop switched or the display mode changed
		s.reset()
	case changed:
		s.fresh = false
		return frame{img: img, moves: moves}
	case s.fresh: // Windows does not promise a first picture of a still screen
		img, _ := s.gdi()
		s.fresh = img == nil
		return frame{img: img}
	}
	return frame{}
}

func (s *source) open() {
	d, err := dup.Open()
	if err != nil {
		s.useGDI(err)
		return
	}
	s.dup, s.fresh = d, true
}

// useGDI gives up Desktop Duplication until the desktop or the screen size changes.
func (s *source) useGDI(err error) {
	s.reset()
	s.noDup, s.gdiFor = true, image.Pt(screenSize())
	fmt.Fprintf(os.Stderr, "Desktop Duplication: %v; using GDI\n", err) // logged by the service
}

func (s *source) reset() {
	if s.dup != nil {
		s.dup.Close()
	}
	s.dup, s.noDup = nil, false
}

// gdi captures the screen with GDI, no sooner than gdiInterval after the last time.
func (s *source) gdi() (*image.RGBA, error) {
	time.Sleep(time.Until(s.gdiAt.Add(gdiInterval)))
	s.gdiAt = time.Now()
	if s.noDup && image.Pt(screenSize()) != s.gdiFor {
		s.noDup = false // a new display mode: Desktop Duplication may work now
	}
	return s.desk.capture()
}
