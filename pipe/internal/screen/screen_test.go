package screen

import (
	"bufio"
	"bytes"
	"image"
	"slices"
	"testing"
)

func TestChangedJoinsRunsOfTiles(t *testing.T) {
	prev := image.NewRGBA(image.Rect(0, 0, 300, 130))
	cur := image.NewRGBA(prev.Bounds())
	copy(cur.Pix, prev.Pix)
	if got := changed(prev, cur); len(got) != 0 {
		t.Fatalf("nothing changed, got %v", got)
	}
	cur.Pix[cur.PixOffset(70, 10)] = 1   // tile (1,0)
	cur.Pix[cur.PixOffset(130, 10)] = 1  // tile (2,0), next to it
	cur.Pix[cur.PixOffset(299, 129)] = 1 // the last, partial tile
	want := []image.Rectangle{image.Rect(64, 0, 192, 64), image.Rect(256, 128, 300, 130)}
	got := changed(prev, cur)
	if len(got) != len(want) || got[0] != want[0] || got[1] != want[1] {
		t.Fatalf("got %v, want %v", got, want)
	}
}

// Runs of the same width on rows below each other join, up to stack rows of tiles, so a whole
// screen goes as a few JPEGs that encode in parallel instead of one per row of tiles.
func TestTileRunsStackRows(t *testing.T) {
	got := tileRuns(image.Rect(0, 0, 200, 600), everyTile)
	want := []image.Rectangle{image.Rect(0, 0, 200, 256), image.Rect(0, 256, 200, 512),
		image.Rect(0, 512, 200, 600)}
	if !slices.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	stair := func(r image.Rectangle) bool { return r.Min.X <= r.Min.Y } // widens row by row
	got = tileRuns(image.Rect(0, 0, 128, 128), stair)
	want = []image.Rectangle{image.Rect(0, 0, 64, 64), image.Rect(0, 64, 128, 128)}
	if !slices.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func TestCompactLength(t *testing.T) {
	for n, want := range map[int][]byte{10: {10}, 200: {0xc8, 0x01}, 70000: {0xf0, 0xa2, 0x04}} {
		var b bytes.Buffer
		w := bufio.NewWriter(&b)
		writeCompactLength(w, n)
		_ = w.Flush()
		if !bytes.Equal(b.Bytes(), want) {
			t.Errorf("%d: got % x, want % x", n, b.Bytes(), want)
		}
	}
}

func TestKeys(t *testing.T) {
	cases := []struct {
		keysym   uint32
		shortcut bool
		want     key
	}{
		{0xff0d, false, key{vk: 0x0d}},                 // Return
		{0xff52, false, key{vk: 0x26, extended: true}}, // Up
		{'5', false, key{vk: '5'}},                     // digits are keys, for PIN boxes
		{'a', false, key{char: 'a'}},                   // typed as itself
		{'c', true, key{vk: 'C'}},                      // Ctrl+C
		{0xce0, false, key{char: 'א'}},                 // Hebrew alef
		{0xffc9, false, key{vk: 0x7b}},                 // F12
		{0xffeb, false, key{vk: 0x5b, extended: true}}, // left Win (noVNC's Super_L)
		{0xffec, false, key{vk: 0x5c, extended: true}}, // right Win (Super_R)
		{0xffe7, false, key{vk: 0xa4}},                 // Meta_L: noVNC sends it for the left Alt
		{0xffe8, false, key{vk: 0xa5, extended: true}}, // Meta_R: the right Alt
		{0xff1b, false, key{vk: 0x1b}},                 // Escape, as in Ctrl+Shift+Esc
		{0xffc2, false, key{vk: 0x74}},                 // F5
	}
	for _, c := range cases {
		if got, ok := keyFor(c.keysym, c.shortcut); !ok || got != c.want {
			t.Errorf("%#x: got %+v", c.keysym, got)
		}
	}
}
