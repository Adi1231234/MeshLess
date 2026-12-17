package screen

import (
	"bufio"
	"encoding/binary"
)

// handshake: version 3.8, no RFB password (the data channel is already the operator's), and a
// 32-bit true-colour pixel format, which JPEG rectangles do not depend on anyway.
func handshake(r *bufio.Reader, w *bufio.Writer, width, height int, name string) error {
	// Each step waits for the viewer's answer: noVNC reads a step only when new data comes, so
	// the security types sent together with the version were never read.
	steps := []struct {
		send   []byte
		answer int
	}{
		{[]byte("RFB 003.008\n"), 12}, // and the viewer's version
		{[]byte{1, 1}, 1},             // one security type, None; the viewer's choice
		{[]byte{0, 0, 0, 0}, 1},       // security result OK; ClientInit (the shared flag)
	}
	for _, step := range steps {
		_, _ = w.Write(step.send)
		if err := w.Flush(); err != nil {
			return err
		}
		if _, err := r.Discard(step.answer); err != nil {
			return err
		}
	}
	_ = binary.Write(w, binary.BigEndian, []uint16{uint16(width), uint16(height)})
	_, _ = w.Write([]byte{32, 24, 0, 1, 0, 255, 0, 255, 0, 255, 16, 8, 0, 0, 0, 0})
	_ = binary.Write(w, binary.BigEndian, uint32(len(name)))
	_, _ = w.WriteString(name)
	return w.Flush()
}
