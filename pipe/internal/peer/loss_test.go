package peer

import (
	"testing"
	"testing/synctest"
	"time"

	"github.com/pion/webrtc/v4"
)

// A line that loses everything but the checks that keep the connection up, and then heals, must
// carry what was sent meanwhile soon after, not when a wait that doubled all along is over.
// The clock is synctest's: the test takes no time.
func TestDataLostInAnOutageArrivesSoonAfterIt(t *testing.T) {
	const outage = 20 * time.Second
	synctest.Test(t, func(t *testing.T) {
		line := newLine(t)
		here, there := line.end(), line.end()
		got := make(chan struct{}, 1)
		there.OnDataChannel(func(dc *webrtc.DataChannel) {
			dc.OnOpen(func() {
				raw, err := dc.Detach()
				if err != nil {
					t.Error(err)
					return
				}
				go func() {
					buf := make([]byte, 64)
					for {
						if _, err := raw.Read(buf); err != nil {
							return
						}
						got <- struct{}{}
					}
				}()
			})
		})
		send := line.join(here, there)
		send("before")
		<-got

		line.lost.Store(true)
		send("during")
		time.Sleep(outage)
		line.lost.Store(false)
		healed := time.Now()
		<-got
		if waited := time.Since(healed); waited > resendAtMost {
			t.Errorf("arrived %v after the outage, want within %v", waited, resendAtMost)
		}
	})
}
