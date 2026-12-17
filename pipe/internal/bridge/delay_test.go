package bridge

import (
	"testing"
	"time"
)

// The store's upload (10.4 Mbit/s) and the home line into it (85 Mbit/s), 13 ms apart, and a
// distant fast path whose round trip needs more than the largest limit.
func TestDelayedFillsTheLineWithAShortQueue(t *testing.T) {
	defer watch()()
	for _, c := range []struct {
		name     string
		rate     float64
		rtt      time.Duration
		wantRate float64
	}{
		{"slow upload", 1.3e6, 13 * time.Millisecond, 1.3e6},
		{"fast line", 10.6e6, 13 * time.Millisecond, 10.6e6},
		{"far and fast", 12.5e6, 100 * time.Millisecond, maxHigh / 0.1},
	} {
		l := &link{rate: c.rate, rtt: c.rtt}
		rate, median, p90 := l.run(newDelayed(), uint64(c.rate*16))
		t.Logf("%s: %.2f MB/s, queue median %v p90 %v", c.name, rate/1e6, median, p90)
		if rate < 0.95*c.wantRate {
			t.Errorf("%s: %.2f MB/s, want at least 95%% of %.2f", c.name, rate/1e6, c.wantRate/1e6)
		}
		if p90 > 2*target {
			t.Errorf("%s: queue p90 %v, want at most %v", c.name, p90, 2*target)
		}
	}
}

// watch counts a screen as watched until the returned func is called.
func watch() func() {
	watched.Add(1)
	return func() { watched.Add(-1) }
}

// With no screen watched, a transfer keeps the old megabyte and its speed.
func TestDelayedKeepsTheMegabyteWhileNoScreenIsWatched(t *testing.T) {
	d := newDelayed()
	if d.high() != maxHigh {
		t.Errorf("limit %d without a screen, want %d", d.high(), maxHigh)
	}
	defer watch()()
	if d.high() != minHigh {
		t.Errorf("limit %d with a screen, want %d to start", d.high(), minHigh)
	}
}

// What the old fixed megabyte did on the store's upload: most of a second of queue.
func TestFixedMegabyteQueuesForMostOfASecond(t *testing.T) {
	l := &link{rate: 1.3e6, rtt: 13 * time.Millisecond}
	_, median, _ := l.run(fixed(maxHigh), 10e6)
	if median < 700*time.Millisecond {
		t.Errorf("queue median %v, the emulation should show the old delay", median)
	}
}

// A path that slows down (another transfer starts on it) shrinks the limit to its new rate.
func TestDelayedFollowsARateDrop(t *testing.T) {
	defer watch()()
	l := &link{rate: 10.6e6, rtt: 13 * time.Millisecond, slowAt: 2000 * chunk, slowRate: 1.3e6}
	_, _, p90 := l.run(newDelayed(), l.slowAt+10e6)
	if p90 > 2*target {
		t.Errorf("queue p90 %v after the drop, want at most %v", p90, 2*target)
	}
}

// A channel that never fills (an interactive session) keeps no record of old writes.
func TestDelayedForgetsAcknowledgedWrites(t *testing.T) {
	d, now := newDelayed(), time.Unix(0, 0)
	for sent := uint64(1); sent <= 100000; sent++ {
		d.wrote(sent, sent-1, now)
	}
	if len(d.marks) > 1 {
		t.Errorf("%d writes remembered, want at most 1", len(d.marks))
	}
}
