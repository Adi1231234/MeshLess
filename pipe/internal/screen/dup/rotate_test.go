package dup

import (
	"image"
	"image/color"
	"testing"
)

// TestRotate turns a 3 by 2 image whose pixels are numbered 0 to 5, row by row.
func TestRotate(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 3, 2))
	for i := range 6 {
		src.SetRGBA(i%3, i/3, color.RGBA{R: uint8(i), A: 255})
	}
	for _, c := range []struct {
		rotation uint32
		want     [][]uint8 // rows of the result
	}{
		{1, [][]uint8{{0, 1, 2}, {3, 4, 5}}},
		{rotate90, [][]uint8{{3, 0}, {4, 1}, {5, 2}}},
		{rotate180, [][]uint8{{5, 4, 3}, {2, 1, 0}}},
		{rotate270, [][]uint8{{2, 5}, {1, 4}, {0, 3}}},
	} {
		size := rotated(3, 2, c.rotation)
		dst := image.NewRGBA(image.Rectangle{Max: size})
		rotate(dst, src, c.rotation)
		if size != image.Pt(len(c.want[0]), len(c.want)) {
			t.Fatalf("rotation %d: size %v", c.rotation, size)
		}
		for y, row := range c.want {
			for x, v := range row {
				if got := dst.RGBAAt(x, y).R; got != v {
					t.Errorf("rotation %d: at %d,%d got %d, want %d", c.rotation, x, y, got, v)
				}
			}
		}
	}
}
