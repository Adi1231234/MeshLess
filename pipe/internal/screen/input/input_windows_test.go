package input

import (
	"testing"
	"unsafe"

	"github.com/lxn/win"
)

// SendInput takes the size of INPUT, the union of its kinds: 40 bytes on 64-bit Windows.
func TestInputLayout(t *testing.T) {
	mouse, key := unsafe.Sizeof(win.MOUSE_INPUT{}), unsafe.Sizeof(win.KEYBD_INPUT{})
	if mouse != 40 || key != 40 {
		t.Fatalf("INPUT must be 40 bytes: mouse %d, key %d", mouse, key)
	}
}
