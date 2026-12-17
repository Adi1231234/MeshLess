package screen

import (
	"bufio"
	"bytes"
	"image"
	"io"
	"testing"
	"time"
)

// Whatever a viewer sends, the helper reads it as messages or ends with an error: it never
// panics and never waits for more than the viewer sent. What it reads, the sender takes.
func FuzzViewerMessages(f *testing.F) {
	for _, seed := range [][]byte{
		{clientSetEncodings, 0, 0, 2, 0xff, 0xff, 0xfe, 0xc7, 0xff, 0xff, 0xfe, 0xbe}, // -313, -322
		{clientUpdateRequest, 0, 0, 0, 0, 0, 0, 64, 0, 64},
		{clientKey, 1, 0, 0, 0, 0, 0xff, 0x0d},
		{clientPointer, 1, 0xff, 0xff, 0xff, 0xff},
		{clientQEMU, qemuExtendedKey, 0, 1, 0, 0, 0, 0x61, 0, 0, 0, 0x1e},
		{clientEnableContinuous, 1, 0, 0, 0, 0, 0, 64, 0, 64},
		{clientCutText, 0, 0, 0, 0xff, 0xff, 0xff, 0xff},
		{clientCutText, 0, 0, 0, 0xff, 0xff, 0xff, 0xf8, 0x1f, 0, 0, 1, 0, 0, 0, 0}, // noVNC's caps
		{clientCutText, 0, 0, 0, 0xff, 0xff, 0xff, 0xf6, 0x10, 0, 0, 1, 0x78, 0x9c}, // a cut Provide
		{clientSetPixelFormat},
	} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, data []byte) {
		out := make(chan message, len(data)+1) // every message takes at least one byte
		_ = readMessages(bufio.NewReader(bytes.NewReader(data)), out)
		s := newSender(bufio.NewWriter(io.Discard), image.Pt(64, 64), func() time.Duration { return 0 })
		for m := range out {
			_ = s.control(m)
		}
	})
}
