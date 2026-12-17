package screen

import (
	"image"
	"image/color"
	"image/draw"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/dup"
	"github.com/Adi1231234/MeshLess/pipe/internal/screen/layout"
)

// twoScreens is a primary monitor of 64x32 with one of 32x32 left of it: All is 96x32.
var twoScreens = layout.Layout{{ID: 1, Rect: image.Rect(0, 0, 64, 32)}, {ID: 2, Rect: image.Rect(-32, 0, 0, 32)}}

func solid(w, h int, c uint8) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.Draw(img, img.Rect, image.NewUniform(color.RGBA{R: c, A: 255}), image.Point{}, draw.Src)
	return img
}

// fakeOutputs stands for the monitors' workers: the test answers each ask itself.
type fakeOutputs struct {
	asks  []chan bool
	shots chan<- shot
}

func startFakes(started chan<- fakeOutputs) startOutputs {
	return func(l layout.Layout, shots chan<- shot) ([]chan<- bool, func()) {
		f := fakeOutputs{shots: shots}
		out := make([]chan<- bool, len(l))
		for i := range l {
			ask := make(chan bool, 1)
			f.asks, out[i] = append(f.asks, ask), ask
		}
		started <- f
		return out, func() {}
	}
}

// answer waits for monitor i to be asked, answers it, and returns whether the ask was urgent.
func (f fakeOutputs) answer(t *testing.T, i int, img *image.RGBA, moves ...dup.Move) bool {
	t.Helper()
	now := <-f.asks[i]
	f.shots <- shot{i: i, img: img, moves: moves}
	return now
}

func redAt(f frame, x, y int) uint8 { return f.img.RGBAAt(x, y).R }

func TestComposer(t *testing.T) {
	current := twoScreens
	started, picks := make(chan fakeOutputs, 2), make(chan pick, 1)
	c := newComposer(current, func() layout.Layout { return current }, startFakes(started))
	out := <-started
	next := func() <-chan frame {
		got := make(chan frame, 1)
		go func() { got <- c.next(picks) }()
		return got
	}
	got := next()
	if !out.answer(t, 0, solid(64, 32, 10)) || !out.answer(t, 1, solid(32, 32, 20)) {
		t.Fatal("a new view asks each monitor for an answer at once")
	}
	f := <-got
	if f.img.Rect != image.Rect(0, 0, 96, 32) || redAt(f, 0, 0) != 20 || redAt(f, 32, 0) != 10 {
		t.Fatalf("all: %v, %d %d", f.img.Rect, redAt(f, 0, 0), redAt(f, 32, 0))
	}
	got = next()
	out.answer(t, 1, nil)
	if f = <-got; f.img != nil {
		t.Fatal("no change: no picture")
	}
	got = next()
	move := dup.Move{From: image.Pt(0, 0), To: image.Rect(10, 0, 20, 10)}
	if out.answer(t, 0, solid(64, 32, 30), move) {
		t.Fatal("a monitor in view since its last answer is not hurried")
	}
	f = <-got
	want := dup.Move{From: image.Pt(32, 0), To: image.Rect(42, 0, 52, 10)}
	if redAt(f, 32, 0) != 30 || len(f.moves) != 1 || f.moves[0] != want {
		t.Fatalf("a change on the primary: %d %v", redAt(f, 32, 0), f.moves)
	}
	picks <- pick{choice: 2, layout: twoScreens, seq: 5}
	f = <-next() // at once: monitor 2 was in view
	if f.img.Rect != image.Rect(0, 0, 32, 32) || f.choice != 2 || f.seq != 5 || redAt(f, 0, 0) != 20 {
		t.Fatalf("monitor 2: %v %d %d", f.img.Rect, f.choice, f.seq)
	}
	got = next()
	out.answer(t, 0, solid(64, 32, 40)) // asked before monitor 2 was picked
	if f = <-got; f.img != nil {
		t.Fatal("a change out of view: no picture")
	}
	picks <- pick{choice: layout.All, layout: twoScreens, seq: 6}
	got = next()
	if !out.answer(t, 0, nil) {
		t.Fatal("a monitor back in view may have changed unseen: asked at once")
	}
	if f = <-got; f.seq != 6 || redAt(f, 32, 0) != 40 || redAt(f, 0, 0) != 20 {
		t.Fatalf("all again: %d %d %d", f.seq, redAt(f, 32, 0), redAt(f, 0, 0))
	}
	current = layout.Layout{{ID: 1, Rect: image.Rect(0, 0, 48, 16)}}
	got = next()
	(<-started).answer(t, 0, solid(48, 16, 50))
	if f = <-got; f.img.Rect != image.Rect(0, 0, 48, 16) || f.choice != layout.All || len(f.layout) != 1 {
		t.Fatalf("another layout: %v %d %v", f.img.Rect, f.choice, f.layout)
	}
}
