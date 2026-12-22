package screen

import (
	"image"
	"runtime"
	"sync"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/layout"
)

// watchScreen sends a frame of the view the viewer picked each time the sender asks on ready,
// as soon as it, the pointer's shape or its place differs from the last frame. It keeps its own OS thread,
// attached to whichever desktop has the input, to read the pointer.
func watchScreen(l layout.Layout, ready <-chan struct{}, picks <-chan pick, frames chan<- frame,
	place *pointerPlace) {
	runtime.LockOSThread()
	var d desk
	var pointer pointerWatch
	c := newComposer(l, layout.Current, watchOutputs)
	for range ready {
		var f frame
		for f.img == nil && f.pointer == nil && f.place == nil {
			f = c.next(picks)
			f.pointer = pointer.changed(d.follow()) // another desktop: its pointer
			view, _ := f.layout.View(f.choice)
			f.place = place.changed(view)
		}
		f.done = make(chan struct{})
		frames <- f
		<-f.done // the sender has read the picture, which the next look overwrites
	}
}

// watchOutputs is a startOutputs that looks at each monitor on its own OS thread.
func watchOutputs(l layout.Layout, shots chan<- shot) ([]chan<- bool, func()) {
	var wg sync.WaitGroup
	asks := make([]chan<- bool, len(l))
	for i, m := range l {
		ask := make(chan bool, 1)
		asks[i] = ask
		wg.Go(func() { watchOutput(i, m.Rect, ask, shots) })
	}
	return asks, func() {
		for _, ask := range asks {
			close(ask)
		}
		wg.Wait()
	}
}

// watchOutput answers each ask with one look at the monitor at rect. It never unlocks its
// thread, so the thread, attached to a desktop, ends with it, and then that desktop's handle
// is closed.
func watchOutput(i int, rect image.Rectangle, asks <-chan bool, shots chan<- shot) {
	runtime.LockOSThread()
	s := source{rect: rect}
	defer s.desk.closeWhenThreadEnds()
	defer s.reset()
	for now := range asks {
		wait := dupWait
		if now {
			wait = 0
		}
		img, moves := s.look(wait)
		shots <- shot{i: i, img: img, moves: moves}
	}
}
