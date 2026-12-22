package serve

import (
	"context"
	"sync"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
)

// reportsMax is how many events wait for the hub at most; later ones are dropped.
const reportsMax = 1000

// reports are the events the hub has not been sent yet. Sessions go on while the hub is away,
// so what happens then waits here until it is back.
type reports struct {
	mu      sync.Mutex
	waiting []hub.Message
	wake    chan struct{} // holds one: there may be something to send, and a hub to send it to
}

func (r *reports) add(m hub.Message) {
	r.mu.Lock()
	if len(r.waiting) < reportsMax {
		r.waiting = append(r.waiting, m)
	}
	r.mu.Unlock()
	r.stir()
}

func (r *reports) stir() {
	select {
	case r.wake <- struct{}{}:
	default:
	}
}

// first is the oldest event waiting.
func (r *reports) first() (hub.Message, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if len(r.waiting) == 0 {
		return hub.Message{}, false
	}
	return r.waiting[0], true
}

func (r *reports) dropFirst() {
	r.mu.Lock()
	r.waiting = r.waiting[1:]
	r.mu.Unlock()
}

// reporter reports a session's events to the hub's event log (docs/protocol.md, "The event log").
func (d *device) reporter(session string) event.Report {
	return func(name string, detail event.Detail) {
		d.reports.add(hub.Message{To: "hub", Type: "event", Event: name, Session: session, Detail: detail})
	}
}

// sendReports sends the events in order, on its own goroutine so a slow hub holds no session
// up, until ctx ends. One that could not be sent waits for the next connection (setHub).
func (d *device) sendReports(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		case <-d.reports.wake:
		}
		for m, ok := d.reports.first(); ok && d.send(m) == nil; m, ok = d.reports.first() {
			d.reports.dropFirst()
		}
	}
}
