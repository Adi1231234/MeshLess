package screen

import (
	"image"
	"image/draw"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/dup"
)

// frame is one look at the screen, lent to the sender until it closes done.
type frame struct {
	img     *image.RGBA // nil when only the pointer changed
	moves   []dup.Move  // what Windows moved since the last frame, in the order it moved them
	pointer *cursor     // the pointer's new shape, or nil for the same
	done    chan struct{}
}

// applyMoves moves regions of img as the viewer will when sent them as CopyRect, and returns
// the moves that fit on img.
func applyMoves(img *image.RGBA, moves []dup.Move) []dup.Move {
	var done []dup.Move
	b := img.Bounds()
	for _, m := range moves {
		from := image.Rectangle{Min: m.From, Max: m.From.Add(m.To.Size())}
		if m.To.Empty() || !m.To.In(b) || !from.In(b) || m.From == m.To.Min {
			continue
		}
		draw.Draw(img, m.To, img, m.From, draw.Src) // image/draw handles overlapping regions
		done = append(done, m)
	}
	return done
}
