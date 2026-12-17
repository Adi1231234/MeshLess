package screen

import (
	"bufio"
	"image"
	"image/color"
)

// The picture has no mouse pointer of its own, so the pointer's shape is sent for the viewer to
// draw. VMware's cursor pseudo-encoding has an alpha channel, which the soft edges and shadow of
// Windows' pointers need; noVNC asks for it ahead of the 1-bit Cursor pseudo-encoding.
const (
	encodingVMwareCursor = 0x574d5664
	vmwareAlphaCursor    = 1
)

// cursor is a pointer shape: straight (not premultiplied) RGBA and the point that clicks.
// An empty picture is a hidden pointer.
type cursor struct {
	img *image.NRGBA
	hot image.Point
}

var hiddenCursor = cursor{img: image.NewNRGBA(image.Rectangle{})}

func writeCursor(w *bufio.Writer, c cursor) {
	size := c.img.Bounds().Size()
	writeRectHeader(w, image.Rectangle{Min: c.hot, Max: c.hot.Add(size)}, encodingVMwareCursor)
	_, _ = w.Write([]byte{vmwareAlphaCursor, 0}) // the cursor type, then padding
	_, _ = w.Write(c.img.Pix)
}

// fromMasks makes the pointer Windows draws from a cursor's two bitmaps, both read as 32-bit
// BGRA rows: colour (or, for a monochrome cursor, its XOR mask) and the AND mask, which is
// black where the pointer covers the screen.
func fromMasks(width, height int, colour, and []byte) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, width, height))
	alpha := hasAlpha(colour)
	var inverted []image.Point
	for i := range width * height {
		p := i * 4
		b, g, r, a := colour[p], colour[p+1], colour[p+2], colour[p+3]
		switch {
		case alpha: // Windows ignores the AND mask of a cursor that has an alpha channel
		case and[p] == 0:
			a = 255
		case b|g|r == 0:
			a = 0
		default: // inverts the screen beneath it
			inverted = append(inverted, image.Pt(i%width, i/width))
			continue
		}
		copy(img.Pix[p:p+4], []byte{r, g, b, a})
	}
	showInverted(img, inverted)
	return img
}

func hasAlpha(bgra []byte) bool {
	for p := 3; p < len(bgra); p += 4 {
		if bgra[p] != 0 {
			return true
		}
	}
	return false
}

// showInverted draws the pixels that invert the screen beneath them (the text I-beam does),
// which a browser cannot do: black, edged in white on the transparent pixels around them, so
// the pointer shows on light and dark alike.
func showInverted(img *image.NRGBA, inverted []image.Point) {
	for _, p := range inverted {
		img.SetNRGBA(p.X, p.Y, color.NRGBA{A: 255})
	}
	white := color.NRGBA{R: 255, G: 255, B: 255, A: 255}
	for _, p := range inverted {
		for dy := -1; dy <= 1; dy++ {
			for dx := -1; dx <= 1; dx++ {
				q := p.Add(image.Pt(dx, dy))
				if q.In(img.Rect) && img.NRGBAAt(q.X, q.Y).A == 0 {
					img.SetNRGBA(q.X, q.Y, white)
				}
			}
		}
	}
}
