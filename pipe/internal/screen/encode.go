package screen

import (
	"bytes"
	"image"
	"image/jpeg"
	"runtime"

	"golang.org/x/sync/errgroup"
)

// encodeJPEGs encodes each rectangle of img as a JPEG at quality, several at once: Go's
// encoder takes about 46 ms for a whole 1080p screen on one core.
func encodeJPEGs(img *image.RGBA, rects []image.Rectangle, quality int) ([][]byte, error) {
	out := make([][]byte, len(rects))
	var g errgroup.Group
	g.SetLimit(runtime.GOMAXPROCS(0))
	for i, r := range rects {
		g.Go(func() error {
			var b bytes.Buffer
			err := jpeg.Encode(&b, img.SubImage(r), &jpeg.Options{Quality: quality})
			out[i] = b.Bytes()
			return err
		})
	}
	return out, g.Wait()
}
