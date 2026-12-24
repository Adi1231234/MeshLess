package serve

import (
	"testing"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/peer"
)

// Two offers with one session id are not two sessions under one name: when one of them ended,
// it took the other's entry with it, and that one was then closed by nothing (not when the
// service stops) and got none of its candidates.
func TestASessionIDNamesOneSession(t *testing.T) {
	d := &device{sessions: map[string]*peer.Conn{}}
	m := hub.Message{From: "client:1", Type: "offer", Session: "s"}
	first, err := d.newSession(m)
	if err != nil {
		t.Fatal(err)
	}
	kept := first
	if second, err := d.newSession(m); err == nil { // taken in, it holds the name now
		kept = second
		_ = first.Close()
	}
	defer kept.Close()
	// The one that ended tells so on a goroutine of its own, soon.
	for end := time.Now().Add(time.Second); time.Now().Before(end); time.Sleep(10 * time.Millisecond) {
		if d.session("s") != kept {
			t.Fatal("the session still open was forgotten when the other one ended")
		}
	}
}
