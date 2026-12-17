package bridge

import (
	"math"
	"time"
)

// A bulk transfer must not fill the queue of a slow upload in front of it while a screen is
// watched: a router there may hold a second or more, and the screen waits behind it. delayed
// keeps the queue short the way LEDBAT does (RFC 6817): it measures the delay its own data
// sees, from being written to being acknowledged, and sizes the limit so that delay stays
// within target of the lowest delay seen, the path's own. Being written to acknowledged
// includes any wait in this side's send buffer, which delays the other channels too.
//
// While no screen is watched the limit is the old megabyte. Yielding costs speed whenever
// anything else delays the acknowledgements (other traffic at either end, a busy Wi-Fi): with
// a round trip alone it cannot tell a queue on the way back from its own, as RFC 6817 says
// (section 3.1). Always on, a store PC's downloads ran 7-13% slower than with the megabyte, so
// it is kept for when someone waits on the screen.
//
// A screen sizes its own limit the same way, so its pictures wait little and still fill the
// line, and does not yield: while one has more to send than its limit lets out (held), every
// bulk limit drops to one message.
const (
	target = 25 * time.Millisecond // the queueing a transfer may add; RFC 6817 allows up to 100
	// One message: all a transfer keeps waiting while a screen is held back.
	minHigh = chunk
	maxHigh = 1 << 20 // the old fixed window: a megabyte keeps a long, fast path busy
)

type delayed struct {
	screen bool // a screen's own limit (Live), which never yields
	limit  float64
	marks  []mark // writes not acknowledged yet
	// base is the lowest delay seen: the path with empty queues. It is never forgotten, unlike
	// RFC 6817's ten minutes of minima, which drift up while the queue is held at the target;
	// a channel lasts one connection, and a new one learns a changed path again.
	base  time.Duration
	round time.Duration // lowest delay seen this round (RFC 6817's MIN filter)
	next  time.Time     // when this round ends: one delay after it began
}

// mark is where a write ended in the stream, and when it was written.
type mark struct {
	end uint64
	at  time.Time
}

func newDelayed() *delayed { return &delayed{limit: minHigh} }

func (d *delayed) high() uint64 {
	switch {
	case d.screen:
		return uint64(d.limit)
	case watched.Load() == 0:
		return maxHigh
	case held.Load() > 0:
		return minHigh
	}
	return uint64(d.limit)
}

func (d *delayed) wrote(sent, acked uint64, now time.Time) {
	d.forget(acked + 1)
	d.marks = append(d.marks, mark{end: sent, at: now})
}

// forget drops the writes that end before offset.
func (d *delayed) forget(offset uint64) {
	for len(d.marks) > 0 && d.marks[0].end < offset {
		d.marks = d.marks[1:]
	}
}

// acked samples the delay of the last byte acknowledged: it was written with the first write
// that ends at or after it. Only called as the channel drains, so now is when the ack came.
func (d *delayed) acked(acked uint64, now time.Time) {
	d.forget(acked)
	if len(d.marks) == 0 {
		return
	}
	delay := now.Sub(d.marks[0].at)
	if d.marks[0].end == acked {
		d.marks = d.marks[1:]
	}
	d.sample(delay, now)
}

// sample adjusts the limit once per round. The delay a limit causes is limit/rate, so scaling
// the limit by (base+target)/delay aims straight at the target; the square root damps that,
// because each round's delay shows the limit of the round before (critical damping would be
// the fourth root, which grows too slowly from an empty queue).
func (d *delayed) sample(delay time.Duration, now time.Time) {
	if d.base == 0 || delay < d.base {
		d.base = delay
	}
	if d.round == 0 || delay < d.round {
		d.round = delay
	}
	if now.Before(d.next) {
		return
	}
	switch queued := d.round - d.base; {
	case queued < target/2: // hardly any queue: double, as a slow start does
		d.limit *= 2
	default:
		d.limit *= math.Sqrt(min(max(float64(d.base+target)/float64(d.round), 0.25), 2))
	}
	d.limit = min(max(d.limit, minHigh), maxHigh)
	d.round, d.next = 0, now.Add(delay)
}
