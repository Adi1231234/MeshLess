// Package layout is the PC's monitors and the views the viewer can pick among them: one
// monitor, or all of them on one picture (the bounding box of the virtual desktop, the gaps
// between monitors black).
package layout

import (
	"image"
	"slices"
)

// Monitor is one monitor. ID is n of its Windows name \\.\DISPLAYn and never 0; Rect is where it
// sits on the virtual desktop, in pixels, so it may start left of or above the primary one.
type Monitor struct {
	ID   uint32
	Rect image.Rectangle
}

// Layout is every monitor showing the desktop, the primary one first.
type Layout []Monitor

// All is the choice of every monitor together.
const All = 0

// Bounds is the smallest rectangle holding every monitor.
func (l Layout) Bounds() image.Rectangle {
	var b image.Rectangle
	for _, m := range l {
		b = b.Union(m.Rect)
	}
	return b
}

// View is the part of the virtual desktop that choice shows: one monitor's rectangle, or Bounds
// for All. ok is false for a monitor that is not in l.
func (l Layout) View(choice uint32) (view image.Rectangle, ok bool) {
	if choice == All {
		return l.Bounds(), true
	}
	i := slices.IndexFunc(l, func(m Monitor) bool { return m.ID == choice })
	if i < 0 {
		return image.Rectangle{}, false
	}
	return l[i].Rect, true
}

// Screens are the monitors choice shows, placed on its picture (relative to View).
func (l Layout) Screens(choice uint32) []Monitor {
	view, ok := l.View(choice)
	if !ok {
		return nil
	}
	var out []Monitor
	for _, m := range l {
		if m.Rect.In(view) {
			out = append(out, Monitor{ID: m.ID, Rect: m.Rect.Sub(view.Min)})
		}
	}
	return out
}

// Choose returns the choice a viewer's request for a picture of size made of screens stands for:
// exactly the screens one choice shows, in any order. ok is false for any other request.
func (l Layout) Choose(size image.Point, screens []Monitor) (choice uint32, ok bool) {
	for _, c := range l.choices() {
		view, _ := l.View(c)
		want := l.Screens(c)
		if size == view.Size() && sameSet(screens, want) {
			return c, true
		}
	}
	return 0, false
}

// sameSet reports whether a and b hold the same monitors, in any order.
func sameSet(a, b []Monitor) bool {
	missing := func(in []Monitor) func(Monitor) bool {
		return func(m Monitor) bool { return !slices.Contains(in, m) }
	}
	return len(a) == len(b) && !slices.ContainsFunc(a, missing(b)) && !slices.ContainsFunc(b, missing(a))
}

// choices is All, then each monitor: on a PC with one monitor, All is the same picture.
func (l Layout) choices() []uint32 {
	out := []uint32{All}
	for _, m := range l {
		out = append(out, m.ID)
	}
	return out
}
