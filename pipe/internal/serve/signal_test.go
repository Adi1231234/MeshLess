package serve

import (
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
)

// A malformed message from a client is answered with an error, never a crash; the hub's own
// messages and errors are never answered.
func TestHandleAnswersBadMessagesWithAnError(t *testing.T) {
	d := &device{startUninstall: func() error { return nil }}
	client := "client:1234"
	for _, m := range []hub.Message{
		{From: client, Type: "offer", Session: "s"}, // no SDP
		{From: client, Type: "candidate", Session: "s"},
		{From: client, Type: "dance", Session: "s"},
	} {
		reply := d.handle(m)
		if reply == nil || reply.Type != "error" || reply.To != client || reply.Session != "s" {
			t.Errorf("%+v: got %+v", m, reply)
		}
	}
	for _, m := range []hub.Message{
		{From: client, Type: "error", Error: "unreachable"},
		{Type: "error", Error: "unreachable"},
		{From: "hub", Type: "dance"},
		{From: "hub", Type: "uninstall"},
	} {
		if reply := d.handle(m); reply != nil {
			t.Errorf("%+v: answered %+v", m, reply)
		}
	}
}
