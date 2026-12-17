package screen

import (
	"image"
	"time"
)

// As KasmVNC does, the JPEG quality follows how the screen changes: lower while much of it
// keeps changing (scrolling, a video, a dragged window) so a slow link keeps up, and once it is
// still, what was sent at the lower quality is sent again at the full one.
const (
	stillQuality  = 80
	movingQuality = 40
	settleAfter   = 300 * time.Millisecond
	movingShare   = 16 // a change of 1/16 of the screen or more, soon after the last, is motion
)

type quality struct {
	last   time.Time            // when the last update was sent
	lossy  map[image.Point]bool // tiles, by index, last sent at movingQuality
	settle *time.Timer          // fires settleAfter after the last update at movingQuality
}

func newQuality() quality {
	settle := time.NewTimer(time.Hour)
	settle.Stop()
	return quality{lossy: map[image.Point]bool{}, settle: settle}
}

// choose is the quality for an update of rects on a screen of the given size.
func (q *quality) choose(rects []image.Rectangle, screen image.Point, now time.Time) int {
	area := 0
	for _, r := range rects {
		area += r.Dx() * r.Dy()
	}
	if now.Sub(q.last) < settleAfter && area*movingShare >= screen.X*screen.Y {
		return movingQuality
	}
	return stillQuality
}

// sent records an update sent at now: which tiles now show less than full quality.
func (q *quality) sent(u update, now time.Time) {
	q.last = now
	for _, c := range u.copies { // a copy of a blurred region is blurred too
		blurred := false
		forTiles(image.Rectangle{Min: c.From, Max: c.From.Add(c.To.Size())},
			func(t image.Point) { blurred = blurred || q.lossy[t] })
		forTiles(c.To, func(t image.Point) { q.lossy[t] = q.lossy[t] || blurred })
	}
	for _, r := range u.rects {
		forTiles(r, func(t image.Point) { q.lossy[t] = u.quality < stillQuality })
	}
	if u.quality < stillQuality {
		q.settle.Reset(settleAfter)
	}
}

// blurred returns the regions of a screen of bounds b last sent at less than full quality.
func (q *quality) blurred(b image.Rectangle) []image.Rectangle {
	return tileRuns(b, func(t image.Rectangle) bool { return q.lossy[t.Min.Div(tile)] })
}

// forget is for a new screen: nothing on it was sent yet.
func (q *quality) forget() { clear(q.lossy) }

// forTiles calls f with the index of every tile r touches.
func forTiles(r image.Rectangle, f func(image.Point)) {
	for y := r.Min.Y / tile; y*tile < r.Max.Y; y++ {
		for x := r.Min.X / tile; x*tile < r.Max.X; x++ {
			f(image.Pt(x, y))
		}
	}
}
