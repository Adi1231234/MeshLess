package screen

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"image"
	"sync"
	"testing"
)

// mouse is a PC's pointer: moved by the person there and read by pointerPlace.
type mouse struct {
	mu sync.Mutex
	at image.Point
}

func (m *mouse) move(x, y int) {
	m.mu.Lock()
	m.at = image.Pt(x, y)
	m.mu.Unlock()
}

func (m *mouse) read() (image.Point, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.at, true
}

func TestPointerPlaceTellsOnlyWhatTheViewerDoesNotKnow(t *testing.T) {
	var m mouse
	p := pointerPlace{read: m.read}
	left, both := image.Rect(-100, 0, 0, 50), image.Rect(-100, -20, 200, 80)
	tell := func(step string, view image.Rectangle, want *image.Point) {
		t.Helper()
		got := p.changed(view)
		if (got == nil) != (want == nil) || got != nil && *got != *want {
			t.Fatalf("%s: told %v, want %v", step, got, want)
		}
	}
	at := func(x, y int) *image.Point { return &image.Point{X: x, Y: y} }

	m.move(-90, 10)
	tell("start", both, at(10, 30))
	tell("still", both, nil)
	m.move(-80, 10)
	tell("moved at the PC", both, at(20, 30))
	p.byViewer(func() { m.move(50, 5) })
	tell("moved by the viewer", both, nil)
	m.move(-80, 10)
	tell("moved back at the PC", both, at(20, 30))
	tell("another view", left, at(20, 10))
	m.move(0, 10)
	tell("on the next monitor, past the view's edge", left, nil)
	m.move(-80, 10)
	tell("back on the view", left, at(20, 10))
}

func TestPointerPlaceNeverEchoesTheViewer(t *testing.T) {
	var m mouse
	p := pointerPlace{read: m.read}
	p.byViewer(func() { m.move(5, 5) }) // before the first look at the screen
	done := make(chan struct{})
	go func() {
		defer close(done)
		for x := range 1000 {
			p.byViewer(func() { m.move(x, 1) })
		}
	}()
	for looking := true; looking; {
		select {
		case <-done:
			looking = false
		default:
		}
		if got := p.changed(image.Rect(0, 0, 2000, 10)); got != nil {
			t.Fatalf("the viewer's own move came back as %v", *got)
		}
	}
}

func TestSenderSendsPointerPosOnlyToAViewerThatListsIt(t *testing.T) {
	for _, listed := range []bool{true, false} {
		encodings := []int32{encodingTight}
		if listed {
			encodings = append(encodings, encodingPointerPos)
		}
		var b, list bytes.Buffer
		list.Write([]byte{0, 0, byte(len(encodings))})
		_ = binary.Write(&list, binary.BigEndian, encodings)
		m, err := readEncodings(bufio.NewReader(&list))
		s := newSender(bufio.NewWriter(&b), oneScreen(64, 64), noCPU)
		if err != nil || s.control(m) != nil {
			t.Fatal("SetEncodings failed")
		}
		s.waiting = true
		at := image.Pt(0x102, 0x304)
		if err := s.show(frame{place: &at, layout: s.layout, done: make(chan struct{})}); err != nil {
			t.Fatal(err)
		}
		var want []byte
		if listed { // one rectangle: x, y, no size, -232
			want = []byte{0, 0, 0, 1, 1, 2, 3, 4, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0x18}
		}
		if !bytes.Equal(b.Bytes(), want) || s.waiting == listed {
			t.Errorf("listed %v: sent % x, still waiting %v", listed, b.Bytes(), s.waiting)
		}
	}
}
