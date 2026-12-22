package screen

import (
	"image"
	"os"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/input"
)

// The pointer must be where the viewer put it as soon as the injection returns, or the watcher
// would tell the viewer its own move. This moves the real pointer, so it runs only in CI.
func TestInjectedMoveIsReadBackAtOnce(t *testing.T) {
	if os.Getenv("CI") == "" {
		t.Skip("moves this PC's pointer")
	}
	before, ok := pointerAt()
	if !ok {
		t.Fatal("no desktop")
	}
	in := input.New(func() {})
	defer in.Pointer(0, before)
	w, h := screenSize()
	for i := range 50 {
		asked := image.Pt(w/4+i, h/4+i)
		in.Pointer(0, asked)
		if got, _ := pointerAt(); got != asked {
			t.Fatalf("move %d: the pointer is at %v, asked for %v", i, got, asked)
		}
	}
}
