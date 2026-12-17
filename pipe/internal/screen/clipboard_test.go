package screen

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"image"
	"io"
	"testing"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/clipboard"
)

// serverCutText reads one extended ServerCutText the helper sent and returns its flags.
func serverCutText(t *testing.T, r *bufio.Reader) uint32 {
	t.Helper()
	var head [8]byte
	if _, err := io.ReadFull(r, head[:]); err != nil || head[0] != 3 {
		t.Fatalf("not a ServerCutText: % x (%v)", head, err)
	}
	body := make([]byte, -int32(binary.BigEndian.Uint32(head[4:])))
	if _, err := io.ReadFull(r, body); err != nil {
		t.Fatal(err)
	}
	return binary.BigEndian.Uint32(body)
}

const (
	capsFlags   = 0x1f000001
	notifyText  = 0x08000001
	notifyEmpty = 0x08000000
	requestText = 0x02000001
	provideText = 0x10000001
)

func TestClipboardExchange(t *testing.T) {
	var b bytes.Buffer
	w := bufio.NewWriter(&b)
	r := bufio.NewReader(&b)
	s := newSender(w, image.Pt(64, 64), noCPU)
	_ = s.control(message{kind: msgEncodings, clipboard: true})
	if f := serverCutText(t, r); f != capsFlags {
		t.Fatalf("caps %#x", f)
	}
	_ = s.copied(clipboard.Change{Text: "already there", Quiet: true}) // never announced
	_ = s.copied(clipboard.Change{Text: "שלום"})
	if f := serverCutText(t, r); f != notifyText {
		t.Fatalf("after a copy %#x, want notify", f)
	}
	_ = s.control(message{kind: msgClipboard, clip: clipboard.Message{Action: clipboard.Request, Text: true}})
	if f := serverCutText(t, r); f != provideText {
		t.Fatalf("after a request %#x, want provide", f)
	}
	_ = s.control(message{kind: msgClipboard, clip: clipboard.Message{Action: clipboard.Notify, Text: true}})
	if f := serverCutText(t, r); f != requestText {
		t.Fatalf("after the viewer's notify %#x, want request", f)
	}
	_ = s.copied(clipboard.Change{}) // emptied, on the way to new text: not told
	if b.Len() != 0 {
		t.Errorf("% x left over", b.Bytes())
	}
}

func TestNoClipboardWithoutTheExtension(t *testing.T) {
	var b bytes.Buffer
	s := newSender(bufio.NewWriter(&b), image.Pt(64, 64), noCPU)
	_ = s.control(message{kind: msgEncodings})
	_ = s.copied(clipboard.Change{Text: "x"})
	_ = s.control(message{kind: msgClipboard, clip: clipboard.Message{Action: clipboard.Request, Text: true}})
	if b.Len() != 0 {
		t.Errorf("sent % x to a viewer that did not ask for the clipboard", b.Bytes())
	}
}

func TestPasteGate(t *testing.T) {
	var g pasteGate
	if g.shut() || g.expired() != nil {
		t.Fatal("a new gate is open")
	}
	g.announced()
	g.announced() // a second paste before the first text came
	g.hold(message{kind: msgKey, keysym: 'v'})
	if g.arrived() || !g.shut() {
		t.Fatal("opened before the second text came")
	}
	if !g.arrived() || len(g.open()) != 1 || g.shut() {
		t.Fatal("did not open with the second text")
	}
	g.announced()
	select {
	case <-g.expired():
	case <-time.After(pasteWait + time.Second):
		t.Fatal("the wait never ran out")
	}
}

func TestReadClipboardMessages(t *testing.T) {
	in := bytes.NewReader([]byte{
		clientSetEncodings, 0, 0, 1, 0xc0, 0xa1, 0xe5, 0xce, // the extended clipboard
		clientCutText, 0, 0, 0, 0xff, 0xff, 0xff, 0xfc, 0x08, 0, 0, 1, // Notify, text
		clientKey, 1, 0, 0, 0, 0, 0, 0x76,
	})
	out := make(chan message, 3)
	_ = readMessages(bufio.NewReader(in), out)
	if m := <-out; m.kind != msgEncodings || !m.clipboard {
		t.Errorf("encodings: %+v", m)
	}
	if m := <-out; m.kind != msgClipboard || m.clip.Action != clipboard.Notify || !m.clip.Text {
		t.Errorf("notify: %+v", m)
	}
	if m := <-out; m.kind != msgKey {
		t.Errorf("the key after it: %+v", m)
	}
}
