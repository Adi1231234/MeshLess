package screen

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"image"
	"image/jpeg"
)

const (
	tile          = 64 // the screen is compared in squares of this many pixels
	jpegQuality   = 70
	encodingTight = 7
	tightJPEG     = 0x90 // Tight compression-control byte: JPEG
)

// changed returns the parts of cur that differ from prev: on each row of tiles, a run of
// changed tiles becomes one rectangle. Everything is changed when there is nothing to compare.
func changed(prev, cur *image.RGBA) []image.Rectangle {
	b := cur.Bounds()
	if prev == nil || prev.Bounds() != b {
		return []image.Rectangle{b}
	}
	var out []image.Rectangle
	for y := b.Min.Y; y < b.Max.Y; y += tile {
		start := -1
		for x := b.Min.X; ; x += tile {
			end := x >= b.Max.X // one step past the last tile closes a run that reaches the edge
			if !end && !same(prev, cur, image.Rect(x, y, x+tile, y+tile).Intersect(b)) {
				if start < 0 {
					start = x
				}
				continue
			}
			if start >= 0 {
				out = append(out, image.Rect(start, y, x, y+tile).Intersect(b))
				start = -1
			}
			if end {
				break
			}
		}
	}
	return out
}

func same(a, b *image.RGBA, r image.Rectangle) bool {
	for y := r.Min.Y; y < r.Max.Y; y++ {
		from, to := a.PixOffset(r.Min.X, y), a.PixOffset(r.Max.X, y)
		if !bytes.Equal(a.Pix[from:to], b.Pix[from:to]) {
			return false
		}
	}
	return true
}

// writeUpdate sends one FramebufferUpdate: a new screen size first if there is one, then a new
// pointer if there is one, then each rectangle as Tight JPEG.
func writeUpdate(w *bufio.Writer, img *image.RGBA, rects []image.Rectangle, resized bool,
	pointer *cursor) error {
	count := len(rects)
	if resized {
		count++
	}
	if pointer != nil {
		count++
	}
	_ = binary.Write(w, binary.BigEndian, []uint16{0, uint16(count)}) // type 0, padding, count
	if resized {
		b := img.Bounds()
		writeRectHeader(w, image.Rect(0, 0, b.Dx(), b.Dy()), encodingDesktopSize)
	}
	if pointer != nil {
		writeCursor(w, *pointer)
	}
	var data bytes.Buffer
	for _, r := range rects {
		data.Reset()
		if err := jpeg.Encode(&data, img.SubImage(r), &jpeg.Options{Quality: jpegQuality}); err != nil {
			return err
		}
		writeRectHeader(w, r, encodingTight)
		_ = w.WriteByte(tightJPEG)
		writeCompactLength(w, data.Len())
		_, _ = w.Write(data.Bytes())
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
