package screen

import (
	"fmt"
	"image"
	"os"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/dup"
)

const (
	// gdiInterval: GDI has no change notification, so without Desktop Duplication a monitor is
	// looked at no more often than this.
	gdiInterval = 100 * time.Millisecond
	// dupWait bounds one wait for a change, so a desktop switch is noticed even if Windows did
	// not end the duplication for it.
	dupWait = time.Second
)

// source takes one monitor with Desktop Duplication, or with GDI where that is not available
// (e.g. no graphics driver, or the monitor is on another graphics adapter): then it tries again
// once the desktop changes. Its thread must stay locked (runtime.LockOSThread), since a thread
// is attached to a desktop.
type source struct {
	rect  image.Rectangle // the monitor on the virtual desktop
	desk  desk
	dup   *dup.Duplicator
	fresh bool // dup has not given a picture yet
	noDup bool
	gdiAt time.Time
	told  string // the way of capturing last logged
}

// look waits up to wait for one change on the monitor; there is no picture if the time ran out.
func (s *source) look(wait time.Duration) (*image.RGBA, []dup.Move) {
	if s.desk.follow() {
		s.reset() // a duplication belongs to the desktop it was made on
	}
	if s.dup == nil && !s.noDup {
		s.open()
	}
	if s.dup == nil {
		img, _ := s.gdi() // nil e.g. mid-switch
		return img, nil
	}
	img, moves, changed, err := s.dup.Next(wait)
	if err == nil {
		s.tell("Desktop Duplication", nil)
	}
	switch {
	case err != nil && s.fresh: // it failed at once: no use opening another right away
		s.useGDI(err)
	case err != nil: // the desktop switched or the display mode changed
		s.reset()
	case changed:
		s.fresh = false
		return img, moves
	case s.fresh: // Windows does not promise a first picture of a still monitor
		img, _ := s.gdi()
		s.fresh = img == nil
		return img, nil
	}
	return nil, nil
}

func (s *source) open() {
	d, err := dup.Open(s.rect)
	if err != nil {
		s.useGDI(err)
		return
	}
	s.dup, s.fresh = d, true
}

// useGDI gives up Desktop Duplication until the desktop changes; a change of the monitors
// starts another source.
func (s *source) useGDI(err error) {
	s.reset()
	s.noDup = true
	s.tell("GDI", err)
}

// tell logs the way the monitor is captured when it changes: as the capture starts, and on a
// fallback to GDI or a return from it, not for each new duplication of the same way.
func (s *source) tell(way string, why error) {
	if way == s.told {
		return
	}
	s.told = way
	if why != nil {
		way += fmt.Sprintf(" (Desktop Duplication: %v)", why)
	}
	fmt.Fprintf(os.Stderr, "capture of %v: %s\n", s.rect, way) // logged by the service
}

func (s *source) reset() {
	if s.dup != nil {
		s.dup.Close()
	}
	s.dup, s.noDup = nil, false
}

// gdi captures the monitor with GDI, no sooner than gdiInterval after the last time.
func (s *source) gdi() (*image.RGBA, error) {
	time.Sleep(time.Until(s.gdiAt.Add(gdiInterval)))
	s.gdiAt = time.Now()
	return s.desk.capture(s.rect)
}
