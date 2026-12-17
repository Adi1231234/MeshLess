package layout

import (
	"image"
	"slices"
	"testing"
)

// Three monitors as a store might have them: the primary one, a portrait one to its left that
// starts higher, and a smaller one to its right; the virtual desktop has gaps.
var three = build([]found{
	{name: `\\.\DISPLAY3`, rect: image.Rect(1920, 0, 3200, 1024)},
	{name: `\\.\DISPLAY1`, rect: image.Rect(0, 0, 1920, 1080), primary: true},
	{name: `\\.\DISPLAY2`, rect: image.Rect(-1080, -400, 0, 1520)},
})

func TestBuildOrdersAndNumbers(t *testing.T) {
	ids := []uint32{three[0].ID, three[1].ID, three[2].ID}
	if !slices.Equal(ids, []uint32{1, 2, 3}) || !three[0].Rect.Min.Eq(image.Point{}) {
		t.Fatalf("got %v", three)
	}
	odd := build([]found{{name: "weird"}, {name: `\\.\DISPLAY1`}, {name: `\\.\DISPLAY1`}})
	if got := []uint32{odd[0].ID, odd[1].ID, odd[2].ID}; !slices.Equal(got, []uint32{2, 1, 3}) {
		t.Fatalf("names without a free number get the lowest unused: %v", got)
	}
}

func TestViewsAndScreens(t *testing.T) {
	all, _ := three.View(All)
	if all != image.Rect(-1080, -400, 3200, 1520) {
		t.Fatalf("all: %v", all)
	}
	want := []Monitor{{1, image.Rect(1080, 400, 3000, 1480)}, {2, image.Rect(0, 0, 1080, 1920)},
		{3, image.Rect(3000, 400, 4280, 1424)}}
	if got := three.Screens(All); !slices.Equal(got, want) {
		t.Fatalf("all screens: %v", got)
	}
	if got := three.Screens(2); !slices.Equal(got, []Monitor{{2, image.Rect(0, 0, 1080, 1920)}}) {
		t.Fatalf("one monitor: %v", got)
	}
	if _, ok := three.View(7); ok || three.Screens(7) != nil {
		t.Fatal("a monitor that is not there")
	}
}

func TestChoose(t *testing.T) {
	all := three.Screens(All)
	reversed := []Monitor{all[2], all[1], all[0]}
	cases := []struct {
		size    image.Point
		screens []Monitor
		choice  uint32
		ok      bool
	}{
		{image.Pt(4280, 1920), reversed, All, true},
		{image.Pt(1080, 1920), three.Screens(2), 2, true},
		{image.Pt(1280, 1024), []Monitor{{3, image.Rect(0, 0, 1280, 1024)}}, 3, true},
		{image.Pt(1280, 1024), []Monitor{{1, image.Rect(0, 0, 1280, 1024)}}, 0, false}, // wrong size
		{image.Pt(4280, 1920), all[:2], 0, false},
		{image.Pt(4280, 1920), []Monitor{all[0], all[0], all[1]}, 0, false},          // one twice
		{image.Pt(1600, 900), []Monitor{{1, image.Rect(0, 0, 1600, 900)}}, 0, false}, // a window size
	}
	for _, c := range cases {
		if choice, ok := three.Choose(c.size, c.screens); choice != c.choice || ok != c.ok {
			t.Errorf("%v %v: got %d %v", c.size, c.screens, choice, ok)
		}
	}
	one := Layout{{1, image.Rect(0, 0, 1920, 1080)}}
	if choice, ok := one.Choose(image.Pt(1920, 1080), one.Screens(1)); choice != All || !ok {
		t.Fatal("with one monitor, that monitor is the whole picture")
	}
}
