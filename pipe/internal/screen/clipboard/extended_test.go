package clipboard

import (
	"bufio"
	"bytes"
	"compress/zlib"
	"encoding/binary"
	"strings"
	"testing"
)

const hebrew = "שלום עולם\nsecond line: Привет\r\nthird"

// cutText is a ClientCutText as noVNC 1.7.0 builds it (RFB.messages.clientCutText), without
// its message type, which the helper's reader has taken.
func cutText(body []byte, extended bool) []byte {
	length := int32(len(body))
	if extended {
		length = -length
	}
	b := binary.BigEndian.AppendUint32([]byte{0, 0, 0}, uint32(length))
	return append(b, body...)
}

// flags is noVNC's _buildExtendedClipboardFlags: the actions' top byte and the formats' low one.
func flags(actions uint32, formats byte) []byte { return []byte{byte(actions >> 24), 0, 0, formats} }

// provide is noVNC's extendedClipboardProvide: a zlib stream flushed but never ended.
func provide(text string) []byte {
	data := append([]byte(text), 0)
	var stream bytes.Buffer
	z := zlib.NewWriter(&stream)
	_ = binary.Write(z, binary.BigEndian, uint32(len(data)))
	_, _ = z.Write(data)
	_ = z.Flush()
	return append(flags(actionProvide, 1), stream.Bytes()...)
}

func read(t *testing.T, wire ...[]byte) []Message {
	t.Helper()
	r := bufio.NewReader(bytes.NewReader(bytes.Join(wire, nil)))
	var got []Message
	for range wire {
		m, err := Read(r)
		if err != nil {
			t.Fatal(err)
		}
		got = append(got, m)
	}
	return got
}

func TestReadNoVNCMessages(t *testing.T) {
	// noVNC's caps: every action, and text (its format list's key is mistyped, so 1 << NaN is
	// bit 0) with a size of 0.
	caps := append(flags(0x1f000000, 1), 0, 0, 0, 0)
	got := read(t, cutText(caps, true), cutText(flags(actionNotify, 1), true),
		cutText(flags(actionRequest, 1), true), cutText(provide(toCRLF(hebrew)), true))
	if m := got[0]; m.Action != Caps || !m.Text || !m.Notifies {
		t.Errorf("caps: %+v", m)
	}
	if got[1].Action != Notify || !got[1].Text || got[2].Action != Request {
		t.Errorf("notify, request: %+v", got[1:3])
	}
	if m := got[3]; m.Action != Provide || m.Content != toCRLF(hebrew) {
		t.Errorf("provide: %+v", m)
	}
}

func TestReadOriginalCutText(t *testing.T) {
	m := read(t, cutText([]byte("caf\xe9\nok"), false))[0]
	if m.Action != Provide || m.Content != "café\r\nok" {
		t.Errorf("got %+v", m)
	}
}

func TestSkipsWhatItCannotTake(t *testing.T) {
	huge := make([]byte, maxWire+1)
	bomb := provide(strings.Repeat("a", MaxText+1))
	got := read(t, cutText(huge, true), cutText(bomb, true), cutText([]byte{1}, true),
		cutText(flags(actionNotify, 1), true))
	for i, m := range got[:3] {
		if m.Action != None {
			t.Errorf("message %d: %+v, want None", i, m)
		}
	}
	if got[3].Action != Notify {
		t.Errorf("the message after them: %+v", got[3])
	}
}

func TestWriteProvideRoundTrip(t *testing.T) {
	var b bytes.Buffer
	w := bufio.NewWriter(&b)
	if err := WriteProvide(w, hebrew); err != nil {
		t.Fatal(err)
	}
	wire := b.Bytes()
	if wire[0] != serverCutText || int32(binary.BigEndian.Uint32(wire[4:])) != -int32(len(wire)-8) {
		t.Fatalf("header % x", wire[:8])
	}
	m := parse(wire[8:])
	if m.Action != Provide || m.Content != toCRLF(hebrew) {
		t.Errorf("got %+v", m)
	}
}

func TestWriteCaps(t *testing.T) {
	var b bytes.Buffer
	_ = WriteCaps(bufio.NewWriter(&b))
	want := []byte{3, 0, 0, 0, 0xff, 0xff, 0xff, 0xf8, 0x1f, 0, 0, 1, 0, 0, 0, 0}
	if !bytes.Equal(b.Bytes(), want) {
		t.Errorf("got % x, want % x", b.Bytes(), want)
	}
}

func TestLineEnds(t *testing.T) {
	if got := toCRLF("a\nb\r\nc\rd"); got != "a\r\nb\r\nc\r\nd" {
		t.Errorf("got %q", got)
	}
}

func TestEncodingNumber(t *testing.T) {
	if e := Encoding; uint32(e) != 0xC0A1E5CE {
		t.Errorf("got %#x", uint32(e))
	}
}
