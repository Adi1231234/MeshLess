package clipboard

import (
	"bufio"
	"bytes"
	"compress/zlib"
	"encoding/binary"
	"io"
)

// maxWire bounds a message read whole: the most text, its size and NUL, and room for zlib's
// overhead on text that does not compress. A longer message is skipped unread.
const maxWire = MaxText + MaxText/64 + 64

// Read reads a ClientCutText after its message type. A positive length is the original message,
// ISO 8859-1 text, taken as a Provide; a negative one is an extended message of that many bytes.
// What the helper does not act on comes back as None; only a broken stream is an error.
func Read(r *bufio.Reader) (Message, error) {
	var head [7]byte // padding, length
	if _, err := io.ReadFull(r, head[:]); err != nil {
		return Message{}, err
	}
	length := int64(int32(binary.BigEndian.Uint32(head[3:])))
	extended := length < 0
	if extended {
		length = -length
	}
	if length > maxWire {
		_, err := r.Discard(int(length))
		return Message{}, err
	}
	body := make([]byte, length)
	if _, err := io.ReadFull(r, body); err != nil {
		return Message{}, err
	}
	if !extended {
		return Message{Action: Provide, Text: true, Content: toCRLF(fromLatin1(body))}, nil
	}
	return parse(body), nil
}

// parse reads an extended message's flags and what follows them.
func parse(body []byte) Message {
	if len(body) < 4 {
		return Message{}
	}
	flags := binary.BigEndian.Uint32(body)
	m := Message{Action: actionOf(flags), Text: flags&formatText != 0}
	switch m.Action {
	case Caps: // the sizes after the flags are the viewer's limits for what it is sent unasked,
		// and the helper never sends unasked
		m.Notifies = flags&actionNotify != 0
	case Provide:
		if !m.Text {
			return Message{}
		}
		text, ok := inflateText(body[4:])
		if !ok {
			return Message{}
		}
		m.Content = text
	}
	return m
}

// inflateText reads the text from a Provide's zlib stream: the first size and data pair, since
// text is the lowest format bit. The stream is read only as far as the text: noVNC flushes it
// without ending it, so it has no end to wait for.
func inflateText(stream []byte) (string, bool) {
	z, err := zlib.NewReader(bytes.NewReader(stream))
	if err != nil {
		return "", false
	}
	var size [4]byte
	if _, err := io.ReadFull(z, size[:]); err != nil {
		return "", false
	}
	n := binary.BigEndian.Uint32(size[:])
	if n > MaxText+1 {
		return "", false
	}
	data := make([]byte, n)
	if _, err := io.ReadFull(z, data); err != nil {
		return "", false
	}
	return toCRLF(fromUTF8(data)), true
}
