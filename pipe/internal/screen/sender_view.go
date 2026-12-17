package screen

import (
	"image"
	"slices"
	"sync/atomic"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/layout"
)

// views is what the sender knows of the PC's monitors and of the view the viewer has: all of
// them, or one (docs/protocol.md). A viewer that lists ExtendedDesktopSize is told the
// monitors and may ask for another view; any other viewer sees all of them.
type views struct {
	extended bool                        // the viewer lists ExtendedDesktopSize
	told     bool                        // and was told layout and choice
	layout   layout.Layout               // the monitors in the last frame
	choice   uint32                      // the view in the last frame
	seq      uint64                      // the last pick sent
	pending  []request                   // SetDesktopSize requests no frame has answered yet
	picks    chan pick                   // to the source, which takes only the latest
	origin   atomic.Pointer[image.Point] // the view's top left on the virtual desktop
}

// request is a SetDesktopSize waiting for the source: choice as found in layout.
type request struct {
	message
	choice uint32
	layout layout.Layout
}

// choose acts on SetDesktopSize: it is answered at once if it asks for no other view, and
// otherwise passed to the source and answered by the first frame after it (follow).
func (s *sender) choose(m message) error {
	if !s.extended {
		return nil // the spec lets only a viewer told the layout ask
	}
	choice, ok := s.layout.Choose(m.size, m.screens)
	switch {
	case !ok:
		return s.tell(byViewer, layoutInvalid)
	case choice == s.choice && len(s.pending) == 0:
		return writeDesktopLayout(s.w, byViewer, layoutOK, m.size, m.screens)
	}
	s.seq++
	s.pending = append(s.pending, request{message: m, choice: choice, layout: s.layout})
	select {
	case <-s.picks: // only the latest counts
	default:
	}
	s.picks <- pick{choice: choice, layout: s.layout, seq: s.seq}
	return nil
}

// tell sends the view the viewer has.
func (s *sender) tell(reason, status int) error {
	view, _ := s.layout.View(s.choice)
	return writeDesktopLayout(s.w, reason, status, view.Size(), s.layout.Screens(s.choice))
}

// follow takes f's view before its picture: it answers the requests f answers, each a success
// if it asked for that view, and tells the viewer the view if no success did.
func (s *sender) follow(f frame) error {
	known := s.told && s.choice == f.choice && slices.Equal(s.layout, f.layout)
	s.layout, s.choice, s.told = f.layout, f.choice, s.extended
	view, _ := f.layout.View(f.choice)
	s.origin.Store(&view.Min)
	if !s.extended {
		return nil
	}
	if len(s.pending) > 0 && f.seq >= s.seq {
		for _, r := range s.pending {
			status, size, screens := layoutInvalid, view.Size(), f.layout.Screens(f.choice)
			if r.choice == f.choice && slices.Equal(r.layout, f.layout) {
				status, size, screens, known = layoutOK, r.size, r.screens, true
			}
			if err := writeDesktopLayout(s.w, byViewer, status, size, screens); err != nil {
				return err
			}
		}
		s.pending = nil
	}
	if known {
		return nil
	}
	return s.tell(byServer, layoutOK)
}
