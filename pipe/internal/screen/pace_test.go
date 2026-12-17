package screen

import (
	"testing"
	"time"
)

func noCPU() time.Duration { return 0 }

// clock is a fake process: its time and the CPU time it has used.
type clock struct{ now, cpu time.Duration }

func (c *clock) at() time.Time { return time.Unix(1000, 0).Add(c.now) }

// run asks for n looks, each costing cost of CPU time and wall time once its frame came, as
// soon as the pacer allows, and returns the wall time they took.
func (c *clock) run(p *pacer, n int, cost time.Duration) time.Duration {
	start := c.now
	for range n {
		if d := p.wait(c.at()); d > 0 {
			c.now += d
		}
		p.taken = c.at() // the screen keeps changing: the frame comes at once
		c.now += cost
		c.cpu += cost
	}
	return c.now - start
}

func TestPaceFirstChangeAtOnce(t *testing.T) {
	c := &clock{}
	p := newPacer(func() time.Duration { return c.cpu }, c.at())
	c.run(&p, 50, 80*time.Millisecond) // busy: whole-screen changes
	c.now += 2 * time.Second           // then still
	if d := p.wait(c.at()); d > 0 {
		t.Fatalf("the first change after a still moment waited %v", d)
	}
}

func TestPaceKeepsCPUShare(t *testing.T) {
	c := &clock{}
	p := newPacer(func() time.Duration { return c.cpu }, c.at())
	start := c.cpu
	took := c.run(&p, 200, 40*time.Millisecond)
	if share := float64(c.cpu-start) / float64(took); share > cpuShare*1.05 {
		t.Fatalf("used %.2f of a core, the cap is %.2f", share, cpuShare)
	}
}

func TestPaceKeepsRate(t *testing.T) {
	c := &clock{}
	p := newPacer(func() time.Duration { return c.cpu }, c.at())
	took := c.run(&p, 300, time.Millisecond) // cheap updates: only the rate limits
	if rate := 300 / took.Seconds(); rate > maxRate*1.01 || rate < maxRate*0.95 {
		t.Fatalf("%.1f updates a second, the cap is %d", rate, maxRate)
	}
}

// A frame that came only after waiting for a change still starts the gap to the next.
func TestPaceRateCountsFromTheFrame(t *testing.T) {
	c := &clock{}
	p := newPacer(func() time.Duration { return c.cpu }, c.at())
	if d := p.wait(c.at()); d > 0 {
		t.Fatalf("the first look waited %v", d)
	}
	c.now += 100 * time.Millisecond // asked, and the screen changed only now
	p.taken = c.at()
	c.now += time.Millisecond
	if d := p.wait(c.at()); d < time.Second/maxRate-2*time.Millisecond {
		t.Fatalf("the next look may come after %v, two updates in a row", d)
	}
}

// CPU time read in coarse steps (Windows counts it per clock tick) still averages out.
func TestPaceCoarseCPUClock(t *testing.T) {
	c := &clock{}
	coarse := func() time.Duration { return c.cpu.Truncate(15625 * time.Microsecond) }
	p := newPacer(coarse, c.at())
	took := c.run(&p, 200, 20*time.Millisecond)
	if share := float64(c.cpu) / float64(took); share > cpuShare*1.05 || share < cpuShare*0.9 {
		t.Fatalf("used %.2f of a core, the cap is %.2f", share, cpuShare)
	}
}
