package screen

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"image"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/dup"
)

const (
	tile             = 64 // the screen is compared in squares of this many pixels
	stack            = 4  // runs of tiles on up to this many rows become one rectangle
	encodingCopyRect = 1
	encodingTight    = 7
	tightJPEG        = 0x90 // Tight compression-control byte: JPEG
)

// update is one FramebufferUpdate: a new screen size, a new pointer, where it is, regions the viewer copies
// on its own screen, then regions sent as JPEG at quality.
type update struct {
	resized bool
	pointer *cursor
	place   *image.Point
	copies  []dup.Move
	rects   []image.Rectangle
	quality int
}

func (u update) empty() bool {
	return !u.resized && u.pointer == nil && u.place == nil && len(u.copies) == 0 && len(u.rects) == 0
}

// changed returns the parts of cur that differ from prev, which has the same size.
func changed(prev, cur *image.RGBA) []image.Rectangle {
	return tileRuns(cur.Bounds(), func(t image.Rectangle) bool { return !same(prev, cur, t) })
}

// tileRuns returns the tiles of b that pick chooses as rectangles: a run of chosen tiles on a
// row is one rectangle, and the same run on up to stack rows below it joins it. A rectangle is
// one JPEG with its own headers, and JPEGs are encoded in parallel, hence the limit.
func tileRuns(b image.Rectangle, pick func(image.Rectangle) bool) []image.Rectangle {
	var out []image.Rectangle
	for y := b.Min.Y; y < b.Max.Y; y += tile {
		start := -1
		for x := b.Min.X; ; x += tile {
			end := x >= b.Max.X // one step past the last tile closes a run that reaches the edge
			if !end && pick(image.Rect(x, y, x+tile, y+tile).Intersect(b)) {
				if start < 0 {
					start = x
				}
				continue
			}
			if start >= 0 {
				out = joinAbove(out, image.Rect(start, y, x, y+tile).Intersect(b))
				start = -1
			}
			if end {
				break
			}
		}
	}
	return out
}

// joinAbove adds r to rects, joined to the rectangle just above it if that has r's width.
func joinAbove(rects []image.Rectangle, r image.Rectangle) []image.Rectangle {
	for i, above := range rects {
		if above.Max.Y == r.Min.Y && above.Min.X == r.Min.X && above.Max.X == r.Max.X &&
			above.Dy() < stack*tile {
			rects[i].Max.Y = r.Max.Y
			return rects
		}
	}
	return append(rects, r)
}

func same(a, b *image.RGBA, r image.Rectangle) bool {
	for y := r.Min.Y; y < r.Max.Y; y++ {
		from, to := a.PixOffset(r.Min.X, y), b.PixOffset(r.Min.X, y)
		if !bytes.Equal(a.Pix[from:from+4*r.Dx()], b.Pix[to:to+4*r.Dx()]) {
			return false
		}
	}
	return true
}

// writeUpdate sends u, its JPEG regions taken from img.
func writeUpdate(w *bufio.Writer, img *image.RGBA, u update) error {
	jpegs, err := encodeJPEGs(img, u.rects, u.quality)
	if err != nil {
		return err
	}
	count := len(u.copies) + len(u.rects)
	if u.resized {
		count++
	}
	if u.pointer != nil {
		count++
	}
	if u.place != nil {
		count++
	}
	_ = binary.Write(w, binary.BigEndian, []uint16{0, uint16(count)}) // type 0, padding, count
	if u.resized {
		b := img.Bounds()
		writeRectHeader(w, image.Rect(0, 0, b.Dx(), b.Dy()), encodingDesktopSize)
	}
	if u.pointer != nil {
		writeCursor(w, *u.pointer)
	}
	if u.place != nil {
		writePointerPos(w, *u.place)
	}
	for _, c := range u.copies {
		writeRectHeader(w, c.To, encodingCopyRect)
		_ = binary.Write(w, binary.BigEndian, []uint16{uint16(c.From.X), uint16(c.From.Y)})
	}
	for i, r := range u.rects {
		writeRectHeader(w, r, encodingTight)
		_ = w.WriteByte(tightJPEG)
		writeCompactLength(w, len(jpegs[i]))
		_, _ = w.Write(jpegs[i])
	}
	return w.Flush()
}

func writeRectHeader(w *bufio.Writer, r image.Rectangle, encoding int32) {
	_ = binary.Write(w, binary.BigEndian, []uint16{
		uint16(r.Min.X), uint16(r.Min.Y), uint16(r.Dx()), uint16(r.Dy())})
	_ = binary.Write(w, binary.BigEndian, encoding)
}

// writeCompactLength is Tight's length: 7 bits a byte, low bits first, at most 3 bytes.
func writeCompactLength(w *bufio.Writer, n int) {
	for i := 0; i < 2 && n > 0x7f; i++ {
		_ = w.WriteByte(byte(n&0x7f) | 0x80)
		n >>= 7
	}
	_ = w.WriteByte(byte(n))
}
