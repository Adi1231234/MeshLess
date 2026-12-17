package shell

import (
	"bytes"
	"testing"
)

type fakePty struct {
	bytes.Buffer
	sizes [][2]int
}

func (f *fakePty) Resize(columns, rows int) error {
	f.sizes = append(f.sizes, [2]int{columns, rows})
	return nil
}

func TestFrames(t *testing.T) {
	p := &fakePty{}
	term := term{pty: p}
	for _, frame := range []string{
		"0dir\r", `1{"columns":120,"rows":40}`, "9future", `1{"columns":0,"rows":40}`, "1{", "", "0x",
	} {
		if n, err := term.Write([]byte(frame)); err != nil || n != len(frame) {
			t.Fatalf("%q: wrote %d, %v", frame, n, err)
		}
	}
	if p.String() != "dir\rx" {
		t.Fatalf("typed %q", p.String())
	}
	if len(p.sizes) != 1 || p.sizes[0] != [2]int{120, 40} {
		t.Fatalf("resized %v", p.sizes)
	}
}
