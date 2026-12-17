package screen

import (
	"image"
	"image/draw"
	"slices"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/dup"
	"github.com/Adi1231234/MeshLess/pipe/internal/screen/layout"
)

// shot is one monitor's answer to an ask: its picture at 0,0 and what Windows moved on it, or
// no picture when nothing changed.
type shot struct {
	i     int // the monitor's place in the layout
	img   *image.RGBA
	moves []dup.Move
}

// startOutputs starts a worker for each monitor of l: one look per value on its asks channel
// (capacity 1), answered on shots; a true ask wants the answer at once, changed or not. stop
// closes the asks and waits for the workers to end.
type startOutputs func(l layout.Layout, shots chan<- shot) (asks []chan<- bool, stop func())

// composer puts the monitors' pictures on a picture of the virtual desktop (canvas, the gaps
// between monitors black) and makes frames of the view the viewer chose. It writes the canvas
// only inside next, while no frame is lent to the sender.
type composer struct {
	current func() layout.Layout // the monitors now, or nil if unknown
	start   startOutputs
	layout  layout.Layout
	choice  uint32
	seq     uint64
	canvas  *image.RGBA
	asks    []chan<- bool
	stop    func()
	shots   chan shot
	busy    []bool // asked and not answered yet
	seen    []bool // on the canvas as it is now: in view since its last answer
	fresh   bool   // the view changed: the next frame waits for every monitor in it
}

func newComposer(l layout.Layout, current func() layout.Layout, start startOutputs) *composer {
	c := &composer{current: current, start: start}
	c.rebuild(l)
	return c
}

// rebuild starts over for the monitors of l, showing all of them.
func (c *composer) rebuild(l layout.Layout) {
	if c.stop != nil {
		c.stop()
	}
	c.layout, c.choice, c.fresh = l, layout.All, true
	c.canvas = image.NewRGBA(l.Bounds())
	c.shots = make(chan shot, len(l)) // a worker never waits to answer
	c.asks, c.stop = c.start(l, c.shots)
	c.busy, c.seen = make([]bool, len(l)), make([]bool, len(l))
}

// next returns a frame once a monitor in view changed, once every monitor of a new view
// answered, or without a picture once a monitor answered that nothing changed.
func (c *composer) next(picks <-chan pick) frame {
	for {
		if l := c.current(); l != nil && !slices.Equal(l, c.layout) {
			c.rebuild(l)
		}
		view, _ := c.layout.View(c.choice)
		c.askInside(view)
		var changed bool
		var moves []dup.Move
		select {
		case p := <-picks:
			c.seq, c.fresh = p.seq, true
			if _, ok := c.layout.View(p.choice); ok && slices.Equal(p.layout, c.layout) {
				c.choice = p.choice
			}
			for i, m := range c.layout { // the others may have changed unseen
				c.seen[i] = c.seen[i] && m.Rect.In(view)
			}
			view, _ = c.layout.View(c.choice)
		case s := <-c.shots:
			c.busy[s.i], c.seen[s.i] = false, true
			changed, moves = c.draw(s, view)
		}
		if c.fresh {
			if c.seenInside(view) {
				c.fresh = false
				return c.frame(view, nil, true)
			}
			continue
		}
		return c.frame(view, moves, changed)
	}
}

// askInside asks each idle monitor in view for a look, at once from one not seen.
func (c *composer) askInside(view image.Rectangle) {
	for i, m := range c.layout {
		if m.Rect.In(view) && !c.busy[i] {
			c.busy[i] = true
			c.asks[i] <- !c.seen[i]
		}
	}
}

// draw puts s on the canvas, and reports whether that changed the view and the moves on it.
func (c *composer) draw(s shot, view image.Rectangle) (bool, []dup.Move) {
	if s.img == nil {
		return false, nil
	}
	at := c.layout[s.i].Rect
	draw.Draw(c.canvas, at, s.img, image.Point{}, draw.Src)
	if !at.In(view) {
		return false, nil
	}
	moves := make([]dup.Move, len(s.moves))
	for i, m := range s.moves {
		d := at.Min.Sub(view.Min)
		moves[i] = dup.Move{From: m.From.Add(d), To: m.To.Add(d)}
	}
	return true, moves
}

func (c *composer) seenInside(view image.Rectangle) bool {
	for i, m := range c.layout {
		if m.Rect.In(view) && !c.seen[i] {
			return false
		}
	}
	return true
}

// frame is the view, its picture at 0,0 when changed.
func (c *composer) frame(view image.Rectangle, moves []dup.Move, changed bool) frame {
	f := frame{moves: moves, layout: c.layout, choice: c.choice, seq: c.seq}
	if changed {
		sub := c.canvas.SubImage(view).(*image.RGBA)
		f.img = &image.RGBA{Pix: sub.Pix, Stride: sub.Stride, Rect: image.Rectangle{Max: view.Size()}}
	}
	return f
}
