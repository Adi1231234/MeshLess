package screen

import (
	"bufio"
	"bytes"
	"testing"
)

func TestXTKeys(t *testing.T) {
	for keycode, want := range map[uint32]xtKey{
		0x1e:   {scan: 0x1e},                 // A
		0x0d:   {scan: 0x0d},                 // = (Equal), whatever the PC's layout puts there
		0xcd:   {scan: 0x4d, extended: true}, // Right: 0xE0 0x4D, the example in the RFB spec
		0xdb:   {scan: 0x5b, extended: true}, // left Win (noVNC's MetaLeft, 0xE0 0x5B)
		0x9d:   {scan: 0x1d, extended: true}, // right Ctrl
		0xd3:   {scan: 0x53, extended: true}, // Delete
		0xe0ff: {scan: 0xff, extended: true}, // an 0xE0 pair noVNC sends as is
	} {
		if got := xtKeyFor(keycode); got != want {
			t.Errorf("%#x: got %+v, want %+v", keycode, got, want)
		}
	}
}

// noVNC lists the encoding, the helper answers with the empty rectangle, and keys then come as
// QEMU messages carrying a keycode, next to plain KeyEvents without one (phone typing).
func TestQEMUKeyMessages(t *testing.T) {
	in := []byte{2, 0, 0, 2, 0xff, 0xff, 0xff, 0x21, 0xff, 0xff, 0xfe, 0xfe} // SetEncodings: -223, -258
	in = append(in, 255, 0, 0, 1, 0, 0, 0, '=', 0, 0, 0, 0x0d)               // Equal pressed
	in = append(in, 4, 1, 0, 0, 0, 0, 0x0c, 0xe0)                            // KeyEvent: Hebrew alef
	out := make(chan message, 3)
	_ = readMessages(bufio.NewReader(bytes.NewReader(in)), out)
	want := []message{{kind: msgEncodings, resizable: true, keycodes: true},
		{kind: msgKey, down: true, keysym: '=', keycode: 0x0d}, {kind: msgKey, down: true, keysym: 0xce0}}
	for i, w := range want {
		if got := <-out; got != w {
			t.Errorf("message %d: got %+v, want %+v", i, got, w)
		}
	}
}

func TestQEMUKeysAck(t *testing.T) {
	var b bytes.Buffer
	if err := writeQEMUKeysAck(bufio.NewWriter(&b)); err != nil {
		t.Fatal(err)
	}
	want := []byte{0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff, 0xfe, 0xfe}
	if !bytes.Equal(b.Bytes(), want) {
		t.Fatalf("got % x, want % x", b.Bytes(), want)
	}
}
