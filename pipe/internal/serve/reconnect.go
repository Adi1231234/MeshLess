package serve

import (
	"context"
	"errors"
	"log"
	"time"
)

// settle: Windows tells of one change of the network many times, and starts before the network
// is usable. The hub is tried once it has been quiet for this long.
const settle = time.Second

// reconnect calls connect again and again until ctx ends or the hub turned this PC down, with
// the pauses of retry.go in between. A value on changed (this PC's network changed) ends a pause
// early and starts the pauses over; it does nothing to a connection that is open or being made,
// or to a pause the hub itself asked for.
func reconnect(ctx context.Context, changed <-chan struct{}, connect func(context.Context) (up bool, err error)) {
	var pause time.Duration
	var dropped time.Time // when an open socket last did
	for ctx.Err() == nil {
		forget(changed) // from before this try, which sees the network as it is now
		up, err := connect(ctx)
		if up {
			forget(changed) // from while the socket was open: it is not why the PC tries again
		}
		if errors.Is(err, errTurnedDown) {
			log.Printf("hub: %v; this PC asks again when its service starts again", err)
			<-ctx.Done()
			return
		}
		single := up && time.Since(dropped) > calm
		if up && err != nil {
			dropped = time.Now()
		}
		next := nextPause(err, single, pause)
		if next > 0 && next != pause { // the same wait again is not logged again
			log.Printf("hub: %v (again in %s)", err, next)
		}
		pause = next
		cut := changed
		if hubAskedToWait(err) {
			cut = nil
		}
		if rest(ctx, pause, cut) {
			log.Print("hub: this PC's network changed, trying again now")
			pause = 0
		}
	}
}

// forget drops a change of the network that no one has waited for.
func forget(changed <-chan struct{}) {
	select {
	case <-changed:
	default:
	}
}

// rest waits for pause, or until the network changed and then settled. It tells whether the
// network changed, so also when the pause ended before it had settled.
func rest(ctx context.Context, pause time.Duration, changed <-chan struct{}) bool {
	over := time.After(pause)
	var settled <-chan time.Time
	for {
		select {
		case <-ctx.Done():
			return false
		case <-changed:
			settled = time.After(settle)
		case <-settled:
			return true
		case <-over:
			return settled != nil
		}
	}
}
