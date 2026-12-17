package input

import "time"

// keyGap is the least time between two key events the helper injects. Keys that come together
// (typed fast, or held up by the network and then delivered at once) were injected at once, and
// not every program takes such a burst whole: Windows 11's Notepad typed two of six keys and
// held the rest until more input came, while a classic text box typed all six. Measured there,
// 2 ms between events was enough and 1 ms was not; a USB keyboard reports at most every 8 ms,
// the pace programs are made for.
const keyGap = 8 * time.Millisecond

// pace spaces events at least gap apart, waiting with sleep when one comes sooner.
type pace struct {
	gap   time.Duration
	next  time.Time // the earliest the next event may go
	sleep func(time.Duration)
}

// wait returns once the next event may go, at now or later.
func (p *pace) wait(now time.Time) {
	if early := p.next.Sub(now); early > 0 {
		p.sleep(early)
		now = p.next
	}
	p.next = now.Add(p.gap)
}
