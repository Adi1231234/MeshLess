package screen

import (
	"errors"
	"image"
	"image/draw"
)

var errCannotResize = errors.New("the screen size changed and the viewer cannot follow")

// take brings the viewer's screen (s.shown) up to f and returns the update that does the same
// for the viewer: everything on a new screen, otherwise the moves Windows reported, as copies,
// and then the tiles that still differ.
func (s *sender) take(f frame) (update, error) {
	if f.img == nil { // only the pointer changed
		return update{}, nil
	}
	if size := f.img.Rect.Size(); size != s.size || s.shown == nil {
		if size != s.size && !s.resizable {
			return update{}, errCannotResize
		}
		resized := size != s.size && !s.extended // an extended viewer was told by follow
		s.size, s.shown = size, image.NewRGBA(f.img.Rect)
		draw.Draw(s.shown, s.shown.Rect, f.img, f.img.Rect.Min, draw.Src)
		s.quality.forget()
		return s.whole(resized), nil
	}
	var u update
	if s.copyRect {
		u.copies = applyMoves(s.shown, f.moves)
	}
	u.rects = changed(s.shown, f.img)
	for _, r := range u.rects {
		draw.Draw(s.shown, r, f.img, r.Min, draw.Src)
	}
	return u, nil
}
