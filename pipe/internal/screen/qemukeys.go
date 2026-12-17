package screen

import (
	"bufio"
	"encoding/binary"
	"fmt"
	"image"
	"io"
)

// The QEMU Extended Key Event: a viewer that lists this pseudo-encoding can send each key as
// the scan code of the physical key besides its keysym, once the server answers with an empty
// rectangle of that encoding. Keys then reach Windows as a keyboard sends them, so the PC's own
// layout and shortcuts apply (Ctrl+=, Win+., Alt+Shift), not the viewer's.
const encodingQEMUKeys = -258

const (
	msgQEMU         = 255 // message type of the QEMU client messages
	qemuExtendedKey = 0   // its submessage: a key with a keycode
	keycodePause    = 0xc6
)

// writeQEMUKeysAck tells the viewer to send keycodes, as QEMU does when the viewer lists the
// encoding: a FramebufferUpdate with only that empty rectangle.
func writeQEMUKeysAck(w *bufio.Writer) error {
	_ = binary.Write(w, binary.BigEndian, []uint16{0, 1}) // type 0, padding, one rectangle
	writeRectHeader(w, image.Rectangle{}, encodingQEMUKeys)
	return w.Flush()
}

// readQEMUMessage reads the rest of a QEMU client message: down-flag, keysym and keycode.
func readQEMUMessage(r *bufio.Reader) (message, error) {
	var b [11]byte
	if _, err := io.ReadFull(r, b[:]); err != nil {
		return message{}, err
	}
	if b[0] != qemuExtendedKey {
		return message{}, fmt.Errorf("unknown QEMU client message %d", b[0])
	}
	return message{kind: msgKey, down: binary.BigEndian.Uint16(b[1:]) != 0,
		keysym: binary.BigEndian.Uint32(b[3:]), keycode: binary.BigEndian.Uint32(b[7:])}, nil
}

// An xtKey is a key as a PC keyboard sends it: its set-1 scan code, after 0xE0 or not.
type xtKey struct {
	scan     uint16
	extended bool
}

// xtKeyFor decodes a keycode: a one-byte scan code is itself, and the second byte of an 0xE0
// pair comes with its high bit set (0xcd is 0xE0 0x4D, Right). noVNC sends an 0xE0 pair whose
// second byte has the high bit set as the two bytes.
func xtKeyFor(keycode uint32) xtKey {
	switch {
	case keycode&0xff00 == 0xe000:
		return xtKey{scan: uint16(keycode & 0xff), extended: true}
	case keycode >= 0x80:
		return xtKey{scan: uint16(keycode & 0x7f), extended: true}
	}
	return xtKey{scan: uint16(keycode)}
}
