package screen

import (
	"bufio"
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"io"
	"strings"
	"testing"
	"time"
)

// readServerMessage reads one message the helper sent and names it, e.g. "update copy jpeg".
func readServerMessage(r *bufio.Reader) (string, error) {
	kind, err := r.ReadByte()
	if err != nil || kind == serverEndOfContinuous {
		return "end-of-continuous", err
	}
	var head [3]byte
	if _, err := io.ReadFull(r, head[:]); err != nil {
		return "", err
	}
	names := []string{"update"}
	for range binary.BigEndian.Uint16(head[1:]) {
		var rect [12]byte
		if _, err := io.ReadFull(r, rect[:]); err != nil {
			return "", err
		}
		switch int32(binary.BigEndian.Uint32(rect[8:])) {
		case encodingDesktopSize:
			names = append(names, "size")
		case encodingExtendedDesktopSize: // named with its x and y: who and what came of it
			n, _ := r.ReadByte()
			_, err = r.Discard(3 + 16*int(n))
			names = append(names, fmt.Sprintf("layout%d/%d", rect[1], rect[3]))
		case encodingCopyRect:
			_, err = r.Discard(4)
			names = append(names, "copy")
		case encodingTight:
			_, _ = r.ReadByte() // compression control
			n := 0
			for shift := 0; ; shift += 7 {
				b, _ := r.ReadByte()
				n |= int(b&0x7f) << shift
				if b < 0x80 || shift == 14 {
					break
				}
			}
			_, err = r.Discard(n)
			names = append(names, "jpeg")
		}
		if err != nil {
			return "", err
		}
	}
	return strings.Join(names, " "), nil
}

func screenOf(width, height int, mark image.Point) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	img.Pix[img.PixOffset(mark.X, mark.Y)] = 255
	return img
}

// The noVNC sequence: encodings with ContinuousUpdates, a whole-screen request, then turning
// continuous updates on; afterwards changes come without requests, and turning them off is
// answered with EndOfContinuousUpdates.
func TestSenderContinuousUpdates(t *testing.T) {
	out, in := io.Pipe()
	r := bufio.NewReader(out)
	controls, frames, ready := make(chan message), make(chan frame), make(chan struct{}, 1)
	s := newSender(bufio.NewWriter(in), oneScreen(128, 64), noCPU)
	go func() { _ = s.run(controls, frames, ready, nil) }()
	expect := func(want string) {
		t.Helper()
		if got, err := readServerMessage(r); err != nil || got != want {
			t.Fatalf("got %q (%v), want %q", got, err, want)
		}
	}
	look := func(img *image.RGBA) {
		t.Helper()
		select {
		case <-ready:
		case <-time.After(time.Second):
			t.Fatal("the sender did not ask for a frame")
		}
		frames <- frame{img: img, done: make(chan struct{})}
	}
	controls <- message{kind: msgEncodings, continuous: true, copyRect: true}
	expect("end-of-continuous")
	controls <- message{kind: msgUpdate}
	look(screenOf(128, 64, image.Pt(0, 0)))
	expect("update jpeg")
	controls <- message{kind: msgContinuous, enable: true}
	look(screenOf(128, 64, image.Pt(100, 10))) // no request: continuous updates are on
	expect("update jpeg")
	controls <- message{kind: msgUpdate} // a whole screen, from what the viewer was sent
	expect("update jpeg")
	controls <- message{kind: msgContinuous}
	expect("end-of-continuous")
}

// Without continuous updates a frame is taken only for a request, as before.
func TestSenderWaitsForRequests(t *testing.T) {
	s := newSender(bufio.NewWriter(io.Discard), oneScreen(64, 64), noCPU)
	_ = s.control(message{kind: msgUpdate})
	if !s.waiting {
		t.Fatal("a request with no screen sent yet waits for the first frame")
	}
	_ = s.show(frame{img: screenOf(64, 64, image.Pt(1, 1)), done: make(chan struct{})})
	if s.waiting {
		t.Fatal("the request was answered")
	}
	_ = s.control(message{kind: msgContinuous, enable: true})
	_ = s.control(message{kind: msgUpdate, incremental: true})
	if s.waiting {
		t.Fatal("incremental requests are ignored while continuous updates are on")
	}
}

func TestSenderResize(t *testing.T) {
	s := newSender(bufio.NewWriter(io.Discard), oneScreen(64, 64), noCPU)
	_ = s.show(frame{img: screenOf(64, 64, image.Pt(0, 0)), done: make(chan struct{})})
	if _, err := s.take(frame{img: screenOf(128, 64, image.Pt(0, 0))}); !errors.Is(err, errCannotResize) {
		t.Fatalf("a viewer without DesktopSize: got %v", err)
	}
	s.resizable = true
	if u, err := s.take(frame{img: screenOf(128, 64, image.Pt(0, 0))}); err != nil || !u.resized {
		t.Fatalf("got %+v, %v", u, err)
	}
}
