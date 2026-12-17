package control

import (
	"strings"
	"testing"
)

func TestMessage(t *testing.T) {
	var got messageParams
	old := popup
	popup = func(title, text string, seconds uint32, wait bool) (string, error) {
		got = messageParams{title, text, seconds, wait}
		return "closed", nil
	}
	t.Cleanup(func() { popup = old })
	c := dial(t)
	var r messageResult
	if code, err := call(t, c, "message", map[string]any{"text": "hi", "seconds": 5, "wait": true}, &r); code != -1 {
		t.Fatal(err)
	}
	if r.Answer != "closed" || got != (messageParams{"MeshLess", "hi", 5, true}) {
		t.Fatalf("answer %q, shown %+v", r.Answer, got)
	}
	for _, bad := range []map[string]any{
		{},
		{"text": strings.Repeat("x", maxText+1)},
		{"text": "hi", "title": ""},
		{"text": "hi", "seconds": maxSeconds + 1},
	} {
		if code, _ := call(t, c, "message", bad, nil); code != -32602 {
			t.Errorf("%v: code %d, want -32602", bad, code)
		}
	}
}
