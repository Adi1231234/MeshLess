package screen

import "time"

// The helper runs on PCs people work at. Paced only by the link, a fast one let it send 60
// updates a second at 125% of a core, nearly all of it JPEG. So the next look at the screen also
// waits until the helper's own CPU time is back within cpuShare of one core, and comes no sooner
// than 1/maxRate after the last frame came. Counted from the frame, not from the ask: a look
// that waited for a change would otherwise let the next follow at once, two updates in a row.
// Its CPU time is what is limited, not a guess from the picture: a whole-screen change costs ten
// times a small one. A still moment saves up cpuBurst, so the first change after it is taken and
// sent at once.
const (
	maxRate  = 30  // updates a second: smooth to the eye, half of what a fast link allowed
	cpuShare = 0.5 // of one core
	cpuBurst = 50 * time.Millisecond
)

// pacer says when the sender may ask for the next look at the screen.
type pacer struct {
	cpu     func() time.Duration // the CPU time the process has used so far
	taken   time.Time            // when the last frame came
	debt    time.Duration        // CPU time used beyond the share; below zero when saved up
	seen    time.Time            // when cpu was last read, and what it said
	seenCPU time.Duration
}

func newPacer(cpu func() time.Duration, now time.Time) pacer {
	return pacer{cpu: cpu, debt: -cpuBurst, seen: now, seenCPU: cpu()}
}

// wait is how long after now the next look may be asked for; zero or less is at once.
func (p *pacer) wait(now time.Time) time.Duration {
	c := p.cpu()
	p.debt += c - p.seenCPU - time.Duration(cpuShare*float64(now.Sub(p.seen)))
	p.debt = max(p.debt, -cpuBurst)
	p.seen, p.seenCPU = now, c
	return max(time.Duration(float64(p.debt)/cpuShare), p.taken.Add(time.Second/maxRate).Sub(now))
}
