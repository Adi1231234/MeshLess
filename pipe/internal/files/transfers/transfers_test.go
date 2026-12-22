package transfers

import (
	"encoding/binary"
	"reflect"
	"strings"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
)

func TestPacketsInPiecesOfAnySize(t *testing.T) {
	var stream []byte
	want := []string{"a", "", "hello", strings.Repeat("x", headMax)}
	for _, body := range []string{"a", "", "hello", strings.Repeat("x", headMax+5)} {
		stream = append(binary.BigEndian.AppendUint32(stream, uint32(len(body))), body...)
	}
	for _, piece := range []int{1, 3, 7, len(stream)} {
		var got []string
		p := packets{on: func(head []byte) { got = append(got, string(head)) }}
		for b := stream; len(b) > 0; b = b[min(piece, len(b)):] {
			p.add(b[:min(piece, len(b))])
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("in pieces of %d: %d packets, want %d", piece, len(got), len(want))
		}
	}
}

func TestBrokenPacketsAreIgnored(t *testing.T) {
	s := Watch(nil, func(name string, _ event.Detail) { t.Errorf("reported %s", name) })
	for kind := range 256 {
		for size := range 24 {
			p := append([]byte{byte(kind)}, make([]byte, size)...)
			s.request(p)
			s.answer(p[:min(len(p), 8)])
		}
	}
}

func TestReportedPath(t *testing.T) {
	long := strings.Repeat("a", pathMax+1)
	for path, want := range map[string]string{
		"/C:/a.txt":                        "/C:/a.txt",
		"/C:/a.txt.meshless-part":          "/C:/a.txt",
		"/C:/a.txt.0123abcd.meshless-part": "/C:/a.txt",
		long:                               "..." + long[1:],
	} {
		var got any
		l := tally{report: func(_ string, d event.Detail) { got = d["path"] }}
		l.moved(&file{path: path}, false)
		if got != want {
			t.Errorf("%.40s was reported as %.40s", path, got)
		}
	}
}
