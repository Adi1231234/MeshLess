package input

import (
	"testing"
	"time"
)

// A burst of key events goes out keyGap apart; events further apart go at once.
func TestPaceSpacesABurst(t *testing.T) {
	var slept []time.Duration
	p := pace{gap: keyGap, sleep: func(d time.Duration) { slept = append(slept, d) }}
	now := time.Unix(0, 0)
	for range 3 { // three events at the same moment
		p.wait(now)
	}
	if len(slept) != 2 || slept[0] != keyGap || slept[1] != 2*keyGap {
		t.Fatalf("slept %v, want %v then %v", slept, keyGap, 2*keyGap)
	}
	p.wait(now.Add(time.Second)) // long after
	if len(slept) != 2 {
		t.Fatalf("an event after a pause waited %v", slept[2])
	}
}
