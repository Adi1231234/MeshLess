package clipboard

import (
	"bufio"
	"bytes"
	"compress/zlib"
	"encoding/binary"
)

const serverCutText = 3

// WriteCaps says what the helper takes: text, and every action. Its limit for text sent unasked
// is 0, as the extension recommends, so the viewer always announces new text with a Notify and
// sends it only when asked.
func WriteCaps(w *bufio.Writer) error {
	all := actionCaps | actionRequest | actionPeek | actionNotify | actionProvide
	return write(w, all|formatText, []byte{0, 0, 0, 0})
}

// WriteNotify tells the viewer the PC's clipboard changed, and whether it now holds text.
func WriteNotify(w *bufio.Writer, text bool) error {
	flags := actionNotify
	if text {
		flags |= formatText
	}
	return write(w, flags, nil)
}

// WriteRequest asks the viewer for the text it announced.
func WriteRequest(w *bufio.Writer) error { return write(w, actionRequest|formatText, nil) }

// WriteProvide sends the PC's text: its size and its UTF-8 with a terminating NUL, in a zlib
// stream of its own.
func WriteProvide(w *bufio.Writer, text string) error {
	data := append([]byte(toCRLF(text)), 0)
	var stream bytes.Buffer
	z := zlib.NewWriter(&stream)
	_ = binary.Write(z, binary.BigEndian, uint32(len(data)))
	_, _ = z.Write(data)
	if err := z.Close(); err != nil {
		return err
	}
	return write(w, actionProvide|formatText, stream.Bytes())
}

// write sends one extended ServerCutText: its length negative, then the flags and the rest.
func write(w *bufio.Writer, flags uint32, rest []byte) error {
	_ = w.WriteByte(serverCutText)
	_, _ = w.Write([]byte{0, 0, 0})
	_ = binary.Write(w, binary.BigEndian, -int32(4+len(rest)))
	_ = binary.Write(w, binary.BigEndian, flags)
	_, _ = w.Write(rest)
	return w.Flush()
}
