package screen

import (
	"image"
	"slices"
	"testing"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/dup"
)

func TestQualityFollowsMotion(t *testing.T) {
	q := newQuality()
	screen := image.Pt(1920, 1080)
	big := []image.Rectangle{image.Rect(0, 0, 640, 256)} // about 1/12 of the screen
	small := []image.Rectangle{image.Rect(0, 0, 64, 64)}
	now := time.Unix(1000, 0)
	if got := q.choose(big, screen, now); got != stillQuality {
		t.Fatalf("a change after a still screen: got %d", got)
	}
	q.sent(update{rects: big, quality: stillQuality}, now)
	now = now.Add(50 * time.Millisecond)
	if got := q.choose(big, screen, now); got != movingQuality {
		t.Fatalf("a large change soon after the last: got %d", got)
	}
	if got := q.choose(small, screen, now); got != stillQuality {
		t.Fatalf("typing stays sharp: got %d", got)
	}
	if got := q.choose(big, screen, now.Add(settleAfter)); got != stillQuality {
		t.Fatalf("after the screen settled: got %d", got)
	}
}

// What went out blurred is sent again once still, including what a copy carried elsewhere,
// and a sharp update of the same tiles makes that unnecessary.
func TestQualityRemembersBlurredTiles(t *testing.T) {
	q := newQuality()
	b := image.Rect(0, 0, 256, 128)
	now := time.Unix(1000, 0)
	q.sent(update{rects: []image.Rectangle{image.Rect(0, 0, 128, 64)}, quality: movingQuality}, now)
	move := dup.Move{From: image.Pt(0, 0), To: image.Rect(128, 64, 192, 128)}
	q.sent(update{copies: []dup.Move{move}, quality: stillQuality}, now)
	want := []image.Rectangle{image.Rect(0, 0, 128, 64), image.Rect(128, 64, 192, 128)}
	if got := q.blurred(b); !slices.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	q.sent(update{rects: want, quality: stillQuality}, now)
	if got := q.blurred(b); len(got) != 0 {
		t.Fatalf("all sharp again, got %v", got)
	}
}

func TestApplyMoves(t *testing.T) {
	img := image.NewRGBA(image.Rect(0, 0, 8, 8))
	img.Pix[img.PixOffset(1, 1)] = 7
	moves := []dup.Move{
		{From: image.Pt(0, 0), To: image.Rect(2, 2, 6, 6)},   // overlaps its source
		{From: image.Pt(6, 6), To: image.Rect(0, 0, 4, 4)},   // its source leaves the screen
		{From: image.Pt(0, 0), To: image.Rect(6, 6, 10, 10)}, // so does its destination
	}
	done := applyMoves(img, moves)
	if len(done) != 1 || done[0] != moves[0] {
		t.Fatalf("got %v", done)
	}
	if img.Pix[img.PixOffset(3, 3)] != 7 || img.Pix[img.PixOffset(1, 1)] != 7 {
		t.Fatal("the region did not move as the viewer moves it")
	}
}
