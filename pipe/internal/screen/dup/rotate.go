package dup

import "image"

// The DXGI_MODE_ROTATION values: how far clockwise the screen shows the desktop's image.
const (
	rotate90  = 2
	rotate180 = 3
	rotate270 = 4
)

// rotate draws src, the desktop's image as Windows keeps it, into dst as the screen shows it
// (as WebRTC's screen capturer does): rotation is a DXGI_MODE_ROTATION, and dst is src's size
// turned with it.
func rotate(dst, src *image.RGBA, rotation uint32) {
	w, h := src.Rect.Dx(), src.Rect.Dy()
	for y := range h {
		row := src.Pix[y*src.Stride:]
		for x := range w {
			var at image.Point
			switch rotation {
			case rotate90:
				at = image.Pt(h-1-y, x)
			case rotate180:
				at = image.Pt(w-1-x, h-1-y)
			case rotate270:
				at = image.Pt(y, w-1-x)
			default:
				at = image.Pt(x, y)
			}
			o := at.Y*dst.Stride + at.X*4
			copy(dst.Pix[o:o+4], row[x*4:x*4+4])
		}
	}
}

// rotated is the size of an image of w by h after rotation.
func rotated(w, h int, rotation uint32) image.Point {
	if rotation == rotate90 || rotation == rotate270 {
		return image.Pt(h, w)
	}
	return image.Pt(w, h)
}
