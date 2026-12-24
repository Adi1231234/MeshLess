package sshd

import (
	"bytes"
	"math"
	"sync/atomic"
	"time"

	"golang.org/x/crypto/ssh"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
)

// notRun is the exit code of a program started ahead that did not run the command it got
// (mcp's remote/as_user.ps1); the client then runs it in another. No program ends with it by chance.
const notRun = 0x4D4C0001

// clock is a command's channel, and tells when the command began: at once, or for a program
// started ahead (aheadEnv) when its input goes past the line that prepares it. Until then it
// only waits, maybe for minutes, and it may end with no command ever sent.
type clock struct {
	ssh.Channel
	ahead    bool
	prepared bool
	began    atomic.Pointer[time.Time]
}

func startClock(ch ssh.Channel, ahead bool) *clock {
	c := &clock{Channel: ch, ahead: ahead}
	if !ahead {
		c.start()
	}
	return c
}

func (c *clock) start() {
	now := time.Now()
	c.began.Store(&now)
}

// Read is the command's input, on its way to the command.
func (c *clock) Read(p []byte) (int, error) {
	n, err := c.Channel.Read(p)
	if c.began.Load() == nil {
		c.saw(p[:n])
	}
	return n, err
}

func (c *clock) saw(input []byte) {
	if !c.prepared {
		_, after, found := bytes.Cut(input, []byte("\n"))
		c.prepared, input = found, after
	}
	if c.prepared && len(input) > 0 {
		c.start()
	}
}

// ran is what is reported of the command that ended with code, nil when none ran. Never its
// text, which may hold a secret.
func (c *clock) ran(code int, as runAs) event.Detail {
	began := c.began.Load()
	if began == nil || c.ahead && code == notRun {
		return nil
	}
	d := event.Detail{"exit": code, "seconds": math.Round(time.Since(*began).Seconds()*10) / 10}
	if as.user {
		d["as_user"] = true
	}
	return d
}
