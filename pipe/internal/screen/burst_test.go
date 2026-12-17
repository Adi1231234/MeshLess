package screen

import (
	"bufio"
	"encoding/binary"
	"io"
	"testing"
	"time"
)

// Keys typed fast reach the helper in one write. Every one of them is read at once, while the
// viewer sends nothing more (the stream stays open).
func TestABurstOfKeysIsReadWhole(t *testing.T) {
	var burst []byte
	for _, scan := range []uint32{0x1e, 0x30, 0x2e, 0x20, 0x12, 0x21} { // a to f
		for _, down := range []uint16{1, 0} {
			event := []byte{clientQEMU, qemuExtendedKey, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}
			binary.BigEndian.PutUint16(event[2:], down)
			binary.BigEndian.PutUint32(event[8:], scan)
			burst = append(burst, event...)
		}
	}
	helper, viewer := io.Pipe()
	defer viewer.Close()
	go func() { _, _ = viewer.Write(burst) }()
	messages := make(chan message, 64)
	go func() { _ = readMessages(bufio.NewReader(helper), messages) }()
	for i := range 12 {
		select {
		case m := <-messages:
			if m.kind != msgKey || m.down != (i%2 == 0) || m.keycode == 0 {
				t.Fatalf("event %d read as %+v", i, m)
			}
		case <-time.After(time.Second):
			t.Fatalf("%d of 12 key events read, the rest wait for more input", i)
		}
	}
}
