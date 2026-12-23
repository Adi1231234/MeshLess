package serve

import (
	"errors"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
)

const (
	firstPause = time.Second
	maxPause   = time.Minute
	// calm: a socket that drops when none has for this long is tried again at once. It is longer
	// than maxPause, so a hub that drops each socket it takes stays at one try a minute.
	calm = 2 * maxPause
	// replacedPause: another PC with this device id connected. Each would otherwise knock the
	// other off at once, forever; waiting longer each time lets one of them keep the hub.
	replacedPause = time.Minute
	// removedPause: the hub no longer admits this device (it was removed, or its key is not the one it has),
	// or it has too many requests to join waiting. Asking again now and then costs the hub
	// nothing and lets a re-added device come back.
	removedPause = time.Hour
)

// nextPause is how long to wait before connecting to the hub again, after the last connection
// ended with err (nil: it did what it was for) and last was the pause before it. single: its
// socket was open before it dropped, the first to drop for a while (calm).
func nextPause(err error, single bool, last time.Duration) time.Duration {
	switch {
	case errors.Is(err, hub.ErrRemoved), errors.Is(err, hub.ErrTooMany):
		return removedPause
	case errors.Is(err, hub.ErrReplaced):
		return min(max(2*last, replacedPause), removedPause)
	case err == nil, single:
		return 0
	}
	return min(max(2*last, firstPause), maxPause)
}

// hubAskedToWait: the pause after err is the hub's own wish, not that of a PC that could not
// reach it, so a change of this PC's network must not cut it short.
func hubAskedToWait(err error) bool {
	return errors.Is(err, hub.ErrRemoved) || errors.Is(err, hub.ErrTooMany) || errors.Is(err, hub.ErrReplaced)
}
