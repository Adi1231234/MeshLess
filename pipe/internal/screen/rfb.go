// Package screen is the screen helper: a small RFB (VNC) server on stdin and stdout that shows
// the desktop at the PC's console and types and clicks there. The service starts it in that
// session only while someone is viewing (see internal/session), and the browser's noVNC is the
// viewer. It sends only Tight JPEG rectangles, which every noVNC decodes.
package screen

import (
	"bufio"
	"encoding/binary"
	"fmt"
	"io"
)

// Client messages the helper acts on.
const (
	msgUpdate = iota
	msgKey
	msgPointer
	msgEncodings
	msgContinuous
)

type message struct {
	kind        int
	incremental bool   // msgUpdate
	down        bool   // msgKey
	keysym      uint32 // msgKey
	keycode     uint32 // msgKey: the physical key's scan code (qemukeys.go), or 0 for none
	buttons     uint8  // msgPointer
	x, y        int    // msgPointer
	resizable   bool   // msgEncodings: the viewer takes a new screen size mid-session
	keycodes    bool   // msgEncodings: the viewer can send keycodes
	pointers    bool   // msgEncodings: the viewer draws the pointer shapes it is sent
	copyRect    bool   // msgEncodings: the viewer copies regions of its own screen
	continuous  bool   // msgEncodings: the viewer can take continuous updates
	enable      bool   // msgContinuous: continuous updates on, or off
}

// Client message types (RFC 6143 section 7.5); the QEMU and continuous-updates ones are
// with their extensions (qemukeys.go, continuous.go).
const (
	clientSetPixelFormat = 0
	clientSetEncodings   = 2
	clientUpdateRequest  = 3
	clientKey            = 4
	clientPointer        = 5
	clientCutText        = 6
)

const encodingDesktopSize = -223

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

// readMessages sends every client message the helper acts on to out, and closes out when the
// viewer goes away.
func readMessages(r *bufio.Reader, out chan<- message) error {
	defer close(out)
	for {
		kind, err := r.ReadByte()
		if err != nil {
			return err
		}
		var m message
		switch kind {
		case clientSetPixelFormat: // JPEG does not depend on it
			if _, err = r.Discard(19); err != nil {
				return err
			}
			continue
		case clientSetEncodings:
			m, err = readEncodings(r)
		case clientUpdateRequest:
			var b [9]byte
			_, err = io.ReadFull(r, b[:])
			m = message{kind: msgUpdate, incremental: b[0] != 0}
		case clientKey:
			var b [7]byte
			_, err = io.ReadFull(r, b[:])
			m = message{kind: msgKey, down: b[0] != 0, keysym: binary.BigEndian.Uint32(b[3:])}
		case clientPointer:
			var b [5]byte
			_, err = io.ReadFull(r, b[:])
			m = message{kind: msgPointer, buttons: b[0],
				x: int(binary.BigEndian.Uint16(b[1:])), y: int(binary.BigEndian.Uint16(b[3:]))}
		case msgQEMU:
			m, err = readQEMUMessage(r)
		case clientEnableContinuous:
			m, err = readEnableContinuous(r)
		case clientCutText: // the clipboard is not shared
			var b [7]byte
			if _, err = io.ReadFull(r, b[:]); err == nil {
				_, err = r.Discard(int(binary.BigEndian.Uint32(b[3:])))
			}
			if err != nil {
				return err
			}
			continue
		default:
			return fmt.Errorf("unknown client message %d", kind)
		}
		if err != nil {
			return err
		}
		out <- m
	}
}

func readEncodings(r *bufio.Reader) (message, error) {
	var head [3]byte
	if _, err := io.ReadFull(r, head[:]); err != nil {
		return message{}, err
	}
	list := make([]int32, binary.BigEndian.Uint16(head[1:]))
	if err := binary.Read(r, binary.BigEndian, list); err != nil {
		return message{}, err
	}
	m := message{kind: msgEncodings}
	for _, e := range list {
		m.resizable = m.resizable || e == encodingDesktopSize
		m.keycodes = m.keycodes || e == encodingQEMUKeys
		m.pointers = m.pointers || e == encodingVMwareCursor
		m.copyRect = m.copyRect || e == encodingCopyRect
		m.continuous = m.continuous || e == encodingContinuousUpdates
	}
	return m, nil
}
