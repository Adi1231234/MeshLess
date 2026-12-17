package screen

import (
	"bufio"
	"bytes"
	"image"
	"testing"
)

func TestWriteCursorIsAVMwareAlphaCursor(t *testing.T) {
	img := image.NewNRGBA(image.Rect(0, 0, 2, 1))
	copy(img.Pix, []byte{1, 2, 3, 4, 5, 6, 7, 8})
	var b bytes.Buffer
	w := bufio.NewWriter(&b)
	writeCursor(w, cursor{img: img, hot: image.Pt(1, 0)})
	writeCursor(w, hiddenCursor)
	_ = w.Flush()
	want := []byte{
		0, 1, 0, 0, 0, 2, 0, 1, 0x57, 0x4d, 0x56, 0x64, // hotspot 1,0; 2x1; the encoding
		1, 0, 1, 2, 3, 4, 5, 6, 7, 8, // alpha type, padding, RGBA pixels
		0, 0, 0, 0, 0, 0, 0, 0, 0x57, 0x4d, 0x56, 0x64, 1, 0, // hidden: nothing to draw
	}
	if !bytes.Equal(b.Bytes(), want) {
		t.Fatalf("got % x\nwant % x", b.Bytes(), want)
	}
}

// bgra joins pixels given as B, G, R, A.
func bgra(pixels ...[4]byte) []byte {
	var out []byte
	for _, p := range pixels {
		out = append(out, p[:]...)
	}
	return out
}

var (
	black       = [4]byte{0, 0, 0, 0}
	white       = [4]byte{255, 255, 255, 0}
	transparent = [4]byte{}
)

func TestFromMasksKeepsAnAlphaChannel(t *testing.T) {
	colour := bgra([4]byte{10, 20, 30, 128}, [4]byte{0, 0, 0, 0})
	got := fromMasks(2, 1, colour, bgra(white, black)) // the AND mask is ignored
	if want := []byte{30, 20, 10, 128, 0, 0, 0, 0}; !bytes.Equal(got.Pix, want) {
		t.Fatalf("got %v, want %v", got.Pix, want)
	}
}

func TestFromMasksUsesTheAndMaskWithoutAlpha(t *testing.T) {
	colour := bgra([4]byte{10, 20, 30, 0}, transparent)
	got := fromMasks(2, 1, colour, bgra(black, white))
	if want := []byte{30, 20, 10, 255, 0, 0, 0, 0}; !bytes.Equal(got.Pix, want) {
		t.Fatalf("got %v, want %v", got.Pix, want)
	}
}

// The I-beam inverts the screen beneath it: it is drawn black with a white edge.
func TestFromMasksEdgesInvertedPixels(t *testing.T) {
	and := bgra(white, white, white, white, white, white)
	xor := bgra(transparent, white, transparent, transparent, white, transparent)
	got := fromMasks(3, 2, xor, and)
	for i, want := range []byte{255, 0, 255, 255, 0, 255} { // a 1x2 beam in a 3x2 picture
		if px := got.Pix[i*4 : i*4+4]; px[0] != want || px[1] != want || px[2] != want || px[3] != 255 {
			t.Errorf("pixel %d: got %v, want grey %d, opaque", i, px, want)
		}
	}
}

func TestEncodingsAskForPointers(t *testing.T) {
	var b bytes.Buffer
	b.Write([]byte{0, 0, 2, 0xff, 0xff, 0xff, 0x21, 0x57, 0x4d, 0x56, 0x64}) // -223, VMware
	m, err := readEncodings(bufio.NewReader(&b))
	if err != nil || !m.resizable || !m.pointers {
		t.Fatalf("got %+v, %v", m, err)
	}
}
