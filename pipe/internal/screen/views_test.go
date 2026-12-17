package screen

import (
	"bufio"
	"bytes"
	"image"
	"slices"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/layout"
)

func oneScreen(width, height int) layout.Layout {
	return layout.Layout{{ID: 1, Rect: image.Rect(0, 0, width, height)}}
}

// SetDesktopSize as noVNC sends it for one monitor, and ExtendedDesktopSize's bytes.
func TestDesktopLayoutWire(t *testing.T) {
	in := []byte{clientSetDesktopSize, 0, 0, 32, 0, 32, 1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 32, 0, 32, 0, 0, 0, 0}
	out := make(chan message, 2)
	_ = readMessages(bufio.NewReader(bytes.NewReader(in)), out)
	m := <-out
	want := []layout.Monitor{{ID: 2, Rect: image.Rect(0, 0, 32, 32)}}
	if m.kind != msgSetDesktopSize || m.size != image.Pt(32, 32) || !slices.Equal(m.screens, want) {
		t.Fatalf("got %+v", m)
	}
	var b bytes.Buffer
	_ = writeDesktopLayout(bufio.NewWriter(&b), byViewer, layoutInvalid, image.Pt(96, 32), twoScreens.Screens(layout.All))
	wantBytes := []byte{0, 0, 0, 1, 0, 1, 0, 3, 0, 96, 0, 32, 0xff, 0xff, 0xfe, 0xcc, 2, 0, 0, 0,
		0, 0, 0, 1, 0, 32, 0, 0, 0, 64, 0, 32, 0, 0, 0, 0,
		0, 0, 0, 2, 0, 0, 0, 0, 0, 32, 0, 32, 0, 0, 0, 0}
	if !bytes.Equal(b.Bytes(), wantBytes) {
		t.Fatalf("got % x", b.Bytes())
	}
}

// A viewer that lists ExtendedDesktopSize is told the layout before the picture, and picks a
// monitor and back.
func TestSenderViews(t *testing.T) {
	var b bytes.Buffer
	r := bufio.NewReader(&b)
	s := newSender(bufio.NewWriter(&b), twoScreens, noCPU)
	expect := func(want ...string) {
		t.Helper()
		for _, w := range want {
			if got, err := readServerMessage(r); err != nil || got != w {
				t.Fatalf("got %q (%v), want %q", got, err, w)
			}
		}
		if b.Len() != 0 {
			t.Fatalf("% x left over", b.Bytes())
		}
	}
	show := func(img *image.RGBA, l layout.Layout, choice uint32) {
		_ = s.show(frame{img: img, layout: l, choice: choice, seq: s.seq, done: make(chan struct{})})
	}
	second := []layout.Monitor{{ID: 2, Rect: image.Rect(0, 0, 32, 32)}}
	_ = s.control(message{kind: msgEncodings, resizable: true, extended: true})
	_ = s.control(message{kind: msgUpdate})
	show(solid(96, 32, 1), twoScreens, layout.All)
	expect("update layout0/0", "update jpeg")
	_ = s.control(message{kind: msgSetDesktopSize, size: image.Pt(32, 32), screens: second})
	if p := <-s.picks; p.choice != 2 || p.seq != 1 {
		t.Fatalf("pick %+v", p)
	}
	expect() // answered by the frame of the new view
	show(solid(32, 32, 2), twoScreens, 2)
	expect("update layout1/0", "update jpeg")
	_ = s.control(message{kind: msgSetDesktopSize, size: image.Pt(32, 32), screens: second})
	expect("update layout1/0") // the view it has: at once
	_ = s.control(message{kind: msgSetDesktopSize, size: image.Pt(30, 30), screens: second})
	expect("update layout1/3")
	_ = s.control(message{kind: msgUpdate})
	expect("update layout0/0", "update jpeg")
	if *s.origin.Load() != image.Pt(-32, 0) {
		t.Fatalf("pointer origin %v", *s.origin.Load())
	}
	show(solid(64, 16, 3), oneScreen(64, 16), layout.All) // a monitor was unplugged
	expect("update layout0/0", "update jpeg")
}

// A viewer without ExtendedDesktopSize sees all monitors and cannot pick.
func TestSenderViewsLegacy(t *testing.T) {
	var b bytes.Buffer
	s := newSender(bufio.NewWriter(&b), twoScreens, noCPU)
	_ = s.control(message{kind: msgEncodings, resizable: true})
	_ = s.control(message{kind: msgSetDesktopSize, size: image.Pt(32, 32)})
	if len(s.picks) != 0 || b.Len() != 0 {
		t.Fatal("SetDesktopSize from a viewer never told the layout")
	}
}
