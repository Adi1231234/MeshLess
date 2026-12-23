package serve

import (
	"context"
	"errors"
	"slices"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
)

var errBroke = errors.New("no route")

// tries runs reconnect for length seconds of the test's own clock, and gives the seconds at
// which it tried to connect. connect is what try number n (from 1) does; events are when the
// network changes.
func tries(t *testing.T, length float64, events []float64,
	connect func(ctx context.Context, n int) (up bool, err error)) (at []float64) {
	t.Helper()
	seconds := func(s float64) time.Duration { return time.Duration(s * float64(time.Second)) }
	synctest.Test(t, func(t *testing.T) {
		start := time.Now()
		ctx, cancel := context.WithTimeout(t.Context(), seconds(length))
		defer cancel()
		changed := make(chan struct{}, 1) // as netchange gives them
		for _, event := range events {
			time.AfterFunc(seconds(event), func() {
				select {
				case changed <- struct{}{}:
				default:
				}
			})
		}
		reconnect(ctx, changed, func(ctx context.Context) (bool, error) {
			at = append(at, time.Since(start).Seconds())
			return connect(ctx, len(at))
		})
	})
	return at
}

func TestWhenTheHubIsTriedAgain(t *testing.T) {
	var burst []float64
	for i := range 33 {
		burst = append(burst, 70+float64(i)/16) // the last at 72
	}
	for _, c := range []struct {
		name   string
		err    error
		length float64
		events []float64
		want   []float64
	}{
		{"no event: the usual pauses", errBroke, 190, nil, []float64{0, 1, 3, 7, 15, 31, 63, 123, 183}},
		{"an event ends the wait, and the pauses start over", errBroke, 80, []float64{70},
			[]float64{0, 1, 3, 7, 15, 31, 63, 71, 72, 74, 78}},
		{"a burst is one try", errBroke, 73.5, burst, []float64{0, 1, 3, 7, 15, 31, 63, 73}},
		{"an event just before the pause ends starts them over too", errBroke, 125, []float64{122.5},
			[]float64{0, 1, 3, 7, 15, 31, 63, 123, 124}},
		{"removed: the hour stays", hub.ErrRemoved, 3700, []float64{5, 600}, []float64{0, 3600}},
		{"too many asking: the hour stays", hub.ErrTooMany, 3700, []float64{5}, []float64{0, 3600}},
		{"replaced: the minute stays", hub.ErrReplaced, 100, []float64{5}, []float64{0, 60}},
	} {
		got := tries(t, c.length, c.events, func(context.Context, int) (bool, error) { return false, c.err })
		if !slices.Equal(got, c.want) {
			t.Errorf("%s: tried at %v, want %v", c.name, got, c.want)
		}
	}
}

func TestAnEventWhileConnectedDoesNothing(t *testing.T) {
	// The first connection lives for 100 s with events in it, then the hub is out of reach.
	at := tries(t, 104, []float64{20, 50, 99.5}, func(ctx context.Context, n int) (bool, error) {
		if n > 1 {
			return false, errBroke
		}
		select {
		case <-ctx.Done():
			t.Error("the connection was ended")
		case <-time.After(100 * time.Second):
		}
		return true, errBroke
	})
	// At once after the drop, then the usual pauses: the old events do not shorten them.
	if want := []float64{0, 100, 101, 103}; !slices.Equal(at, want) {
		t.Fatalf("tried at %v, want %v", at, want)
	}
}

func TestAnEventDuringATryCountsForThePauseAfterIt(t *testing.T) {
	at := tries(t, 43, []float64{38}, func(_ context.Context, n int) (bool, error) {
		if n == 6 { // from 31 to 40
			time.Sleep(9 * time.Second)
		}
		return false, errBroke
	})
	if want := []float64{0, 1, 3, 7, 15, 31, 41, 42}; !slices.Equal(at, want) {
		t.Fatalf("tried at %v, want %v", at, want)
	}
}
