package screen

import (
	"bufio"
	"bytes"
	"image"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/dup"
)

func TestReadContinuousMessages(t *testing.T) {
	in := bytes.NewReader([]byte{
		2, 0, 0, 3, 0, 0, 0, 1, 0xff, 0xff, 0xfe, 0xc7, 0xff, 0xff, 0xff, 0x21, // SetEncodings
		150, 1, 0, 0, 0, 0, 7, 128, 4, 56, // EnableContinuousUpdates, on, 1920x1080
		150, 0, 0, 0, 0, 0, 0, 0, 0, 0, // and off
	})
	out := make(chan message, 3)
	_ = readMessages(bufio.NewReader(in), out)
	got := []message{<-out, <-out, <-out}
	if m := got[0]; m.kind != msgEncodings || !m.copyRect || !m.continuous || !m.resizable {
		t.Errorf("encodings: got %+v", m)
	}
	if m := got[1]; m.kind != msgContinuous || !m.enable {
		t.Errorf("on: got %+v", m)
	}
	if m := got[2]; m.kind != msgContinuous || m.enable {
		t.Errorf("off: got %+v", m)
	}
}

func TestWriteCopyRect(t *testing.T) {
	var b bytes.Buffer
	move := dup.Move{From: image.Pt(0, 0), To: image.Rect(8, 8, 24, 24)}
	_ = writeUpdate(bufio.NewWriter(&b), screenOf(64, 64, image.Pt(0, 0)),
		update{copies: []dup.Move{move}})
	want := []byte{0, 0, 0, 1, 0, 8, 0, 8, 0, 16, 0, 16, 0, 0, 0, 1, 0, 0, 0, 0}
	if !bytes.Equal(b.Bytes(), want) {
		t.Fatalf("got % x, want % x", b.Bytes(), want)
	}
}
