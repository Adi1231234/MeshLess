package screen

import (
	"bufio"
	"image"
	"sync"
)

// encodingPointerPos is a rectangle of no size whose x and y are where the PC's pointer is on
// the viewer's screen (docs/protocol.md).
const encodingPointerPos = -232

// pointerPlace tells where the PC's pointer is each time something other than this viewer moved
// it. The thread that clicks for the viewer and the one that watches the screen share it.
type pointerPlace struct {
	read func() (image.Point, bool) // where it is on the virtual desktop, if that can be read

	mu    sync.Mutex
	known bool
	at    image.Point     // the last place told, or where the viewer itself put it
	view  image.Rectangle // the view the viewer had then; empty before the first look
}

// byViewer runs move, which moves the pointer for the viewer, and takes the place it ends at as
// one the viewer knows. The place is read and not taken from the request, as Windows keeps the
// pointer on the monitors.
func (p *pointerPlace) byViewer(move func()) {
	p.mu.Lock()
	defer p.mu.Unlock()
	move()
	if at, ok := p.read(); ok {
		p.known, p.at = true, at
	}
}

// changed returns the pointer's place on view when the viewer does not know it, and otherwise
// nil. Outside view it has none, and it is told once it is back.
func (p *pointerPlace) changed(view image.Rectangle) *image.Point {
	p.mu.Lock()
	defer p.mu.Unlock()
	at, ok := p.read()
	if !ok {
		return nil
	}
	told := p.known && at == p.at && (view == p.view || p.view.Empty())
	p.known, p.at, p.view = true, at, view
	if told || !at.In(view) {
		return nil
	}
	on := at.Sub(view.Min)
	return &on
}

func writePointerPos(w *bufio.Writer, at image.Point) {
	writeRectHeader(w, image.Rectangle{Min: at, Max: at}, encodingPointerPos)
}
