package screen

import (
	"bufio"
	"fmt"
	"io"
	"reflect"
	"testing"
)

// scriptedViewer answers one handshake step per read and logs the order of what each side did.
type scriptedViewer struct {
	answers [][]byte
	log     []string
}

func (v *scriptedViewer) Read(p []byte) (int, error) {
	if len(v.answers) == 0 {
		return 0, io.EOF
	}
	v.log = append(v.log, "viewer answers")
	n := copy(p, v.answers[0])
	v.answers = v.answers[1:]
	return n, nil
}

func (v *scriptedViewer) Write(p []byte) (int, error) {
	v.log = append(v.log, fmt.Sprintf("server sends %d", len(p)))
	return len(p), nil
}

// noVNC reads a step only when new data comes, so the server must send each step only after
// the viewer has answered the one before (it once sent two at once and noVNC hung).
func TestHandshakeWaitsForEachAnswer(t *testing.T) {
	v := &scriptedViewer{answers: [][]byte{[]byte("RFB 003.008\n"), {1}, {1}}}
	if err := handshake(bufio.NewReader(v), bufio.NewWriter(v), 1920, 1080, "pc"); err != nil {
		t.Fatal(err)
	}
	want := []string{"server sends 12", "viewer answers", "server sends 2", "viewer answers",
		"server sends 4", "viewer answers", "server sends 26"}
	if !reflect.DeepEqual(v.log, want) {
		t.Fatalf("got %q, want %q", v.log, want)
	}
}
