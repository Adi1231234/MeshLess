// Package dup reads the screen with Windows' Desktop Duplication API (DXGI), through the COM
// bindings of github.com/kirides/go-d3d: it waits for the screen to change instead of looking on
// a timer, and it says which regions Windows moved, so a viewer can copy them instead of being
// sent them again.
package dup

import "image"

// Move is a region Windows moved on the screen: the pixels at From, To's size, are now at To.
type Move struct {
	From image.Point
	To   image.Rectangle
}
