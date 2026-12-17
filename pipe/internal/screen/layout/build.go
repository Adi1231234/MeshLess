package layout

import (
	"cmp"
	"image"
	"slices"
	"strconv"
	"strings"
)

// found is a monitor as Windows lists it.
type found struct {
	name    string // e.g. \\.\DISPLAY2
	rect    image.Rectangle
	primary bool
}

// build orders the monitors (the primary one, then left to right, then top to bottom) and gives
// each the number of its Windows name as its ID, or the lowest unused one for a name without a
// number.
func build(list []found) Layout {
	slices.SortStableFunc(list, func(a, b found) int {
		if a.primary != b.primary {
			if a.primary {
				return -1
			}
			return 1
		}
		return cmp.Or(cmp.Compare(a.rect.Min.X, b.rect.Min.X), cmp.Compare(a.rect.Min.Y, b.rect.Min.Y))
	})
	l := make(Layout, len(list))
	used := map[uint64]bool{0: true}
	for i, f := range list {
		n, err := strconv.ParseUint(strings.TrimPrefix(f.name, `\\.\DISPLAY`), 10, 32)
		if err == nil && !used[n] {
			l[i].ID, used[n] = uint32(n), true
		}
		l[i].Rect = f.rect
	}
	next := uint64(1)
	for i := range l {
		if l[i].ID == 0 {
			for used[next] {
				next++
			}
			l[i].ID, used[next] = uint32(next), true
		}
	}
	return l
}
