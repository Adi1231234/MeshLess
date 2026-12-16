package screen

import (
	"testing"
	"unsafe"
)

func TestInputLayout(t *testing.T) {
	if unsafe.Sizeof(mouseInput{}) != 40 || unsafe.Sizeof(keyInput{}) != 40 {
		t.Fatalf("INPUT must be 40 bytes: mouse %d, key %d", unsafe.Sizeof(mouseInput{}), unsafe.Sizeof(keyInput{}))
	}
}
