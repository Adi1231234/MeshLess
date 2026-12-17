package bridge

import (
	"testing"
	"time"
)

// A screen whose far side stops reading counts as held back while it waits for room, and no
// longer once it has sent everything; a transfer that waits the same way never counts.
func TestHeldCountsOnlyAWaitingScreen(t *testing.T) {
	for _, c := range []struct {
		name string
		w    Window
		want int32
	}{{"screen", Live, 1}, {"transfer", Bulk, 0}} {
		dc, near, far, _ := connected(t)
		stream, conn := tcpPair(t)
		go Run(dc, near, conn, c.w)
		const total = 4 << 20 // more than the far side's receive window holds unread
		go func() { _, _ = stream.Write(make([]byte, total)) }()

		// Past the screen's window the writer waits for room; the far side reads nothing.
		deadline := time.Now().Add(10 * time.Second)
		for dc.BufferedAmount() <= 32*1024 && time.Now().Before(deadline) {
			time.Sleep(10 * time.Millisecond)
		}
		time.Sleep(200 * time.Millisecond)
		if got := held.Load(); got != c.want {
			t.Errorf("%s waiting for room: held %d, want %d", c.name, got, c.want)
		}
		buf := make([]byte, inbox)
		for got := 0; got < total; {
			n, err := far.Read(buf)
			if err != nil {
				t.Fatalf("%s after %d bytes: %v", c.name, got, err)
			}
			got += n
		}
		time.Sleep(100 * time.Millisecond)
		if got := held.Load(); got != 0 {
			t.Errorf("%s sent everything: held %d, want 0", c.name, got)
		}
	}
}
