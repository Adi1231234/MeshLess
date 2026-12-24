package serve

import (
	"context"
	"testing"
	"time"
)

func TestADropIsAnsweredAtOnceButAHubThatKeepsDroppingIsNot(t *testing.T) {
	const handshake = 100 * time.Millisecond // or the test's clock would stand still
	lived := func(d time.Duration) func(context.Context, int) (bool, error) {
		return func(context.Context, int) (bool, error) {
			time.Sleep(handshake + d)
			return true, errBroke
		}
	}
	at := tries(t, 3600, nil, lived(0))
	if len(at) < 3 || at[1] != handshake.Seconds() {
		t.Fatalf("the first drop was not answered at once: tried at %v", at[:min(3, len(at))])
	}
	if len(at) > 70 { // the pauses up to a minute, then one try a minute
		t.Errorf("a hub that takes the PC and drops it at once was tried %d times in an hour", len(at))
	}
	at = tries(t, 3600, nil, lived(10*time.Minute))
	if len(at) != 6 || at[5]-5*handshake.Seconds() != 5*600 {
		t.Errorf("a drop every ten minutes: tried at %v, want at once each time", at)
	}
}
