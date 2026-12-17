package bridge

import (
	"sort"
	"time"
)

// link emulates one path for the tests: a queue in front of a line of rate bytes/s, then rtt
// until the acknowledgement is back. It is driven the way toChannel drives a channel. Once
// slowAt bytes were sent, the line slows to slowRate (another transfer took the rest).
type link struct {
	rate     float64
	rtt      time.Duration
	slowAt   uint64
	slowRate float64
	free     time.Time // when the line is idle again
	acks     []pending // acknowledgements on their way back, oldest first
	waits    []time.Duration
}

type pending struct {
	at   time.Time
	size uint64
}

// run sends total bytes through lim in chunks and returns the rate achieved and the median and
// 90th percentile of what the data waited in the queue, from a second after the start or the
// slowdown.
func (l *link) run(lim limit, total uint64) (rate float64, median, p90 time.Duration) {
	start := time.Unix(0, 0)
	now := start
	l.free = start
	settled := start.Add(time.Second)
	var sent, acked uint64
	for sent < total {
		if l.slowAt > 0 && sent == l.slowAt {
			l.rate, settled = l.slowRate, now.Add(time.Second)
		}
		if high := lim.high(); sent-acked > high {
			for sent-acked > high { // as room() waits for the channel to drain to high
				now = l.acks[0].at
				acked += l.acks[0].size
				l.acks = l.acks[1:]
			}
			lim.acked(acked, now)
			continue
		}
		begin := now
		if l.free.After(now) {
			begin = l.free
		}
		if now.After(settled) {
			l.waits = append(l.waits, begin.Sub(now))
		}
		l.free = begin.Add(time.Duration(float64(chunk) / l.rate * float64(time.Second)))
		l.acks = append(l.acks, pending{at: l.free.Add(l.rtt), size: chunk})
		sent += chunk
		lim.wrote(sent, acked, now)
	}
	end := l.acks[len(l.acks)-1].at
	sort.Slice(l.waits, func(i, j int) bool { return l.waits[i] < l.waits[j] })
	return float64(total) / end.Sub(start).Seconds(), l.waits[len(l.waits)/2], l.waits[len(l.waits)*9/10]
}
