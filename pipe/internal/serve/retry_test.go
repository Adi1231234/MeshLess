package serve

import (
	"errors"
	"testing"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
)

func TestNextPause(t *testing.T) {
	broke := errors.New("connection reset")
	for _, c := range []struct {
		name   string
		err    error
		single bool
		last   time.Duration
		want   time.Duration
	}{
		{"a dropped socket comes back at once", broke, true, 8 * time.Second, 0},
		{"let in: connects as the device at once", nil, false, 8 * time.Second, 0},
		{"a hub out of reach: a second first", broke, false, 0, time.Second},
		{"then twice as long", broke, false, 8 * time.Second, 16 * time.Second},
		{"at most a minute", broke, false, time.Minute, time.Minute},
		{"a removed device asks hourly", hub.ErrRemoved, false, 0, time.Hour},
		{"a socket the hub closed for removal", hub.ErrRemoved, true, 0, time.Hour},
		{"too many requests to join: hourly", hub.ErrTooMany, false, 0, time.Hour},
		{"replaced: a minute first", hub.ErrReplaced, true, 0, time.Minute},
		{"replaced again: longer", hub.ErrReplaced, true, 4 * time.Minute, 8 * time.Minute},
		{"replaced: at most an hour", hub.ErrReplaced, true, time.Hour, time.Hour},
	} {
		if got := nextPause(c.err, c.single, c.last); got != c.want {
			t.Errorf("%s: got %s, want %s", c.name, got, c.want)
		}
	}
}
