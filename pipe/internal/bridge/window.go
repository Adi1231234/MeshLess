package bridge

import (
	"sync/atomic"
	"time"
)

// A Window says how much may wait unsent or unacknowledged in a channel before the stream is no
// longer read.
type Window struct {
	limit func() limit
	live  bool // carries a screen: see watched
}

// watched counts the screens this process is sending. They share the upload line with every
// bulk channel, whichever peer connection carries them, so while any is watched the bulk
// channels keep that line's queue short (delay.go).
var watched atomic.Int32

// limit is told what was written and acknowledged, and says how much may wait now.
type limit interface {
	high() uint64
	// wrote: sent bytes have been written in all, at now, and acked of them acknowledged.
	wrote(sent, acked uint64, now time.Time)
	// acked: the channel just drained to the limit, with acked bytes acknowledged in all.
	acked(acked uint64, now time.Time)
}

var (
	// Bulk is for commands and files: as much as keeps the path busy (delay.go).
	Bulk = Window{limit: func() limit { return newDelayed() }}
	// Live is for the screen, which sends its newest picture once the last one was taken: what
	// waits here is old. 32 KB is about twice what a 10 Mbit/s upload carries in one 13 ms
	// round trip, so the link stays busy while at most ~40 ms of old screen waits.
	Live = Window{limit: func() limit { return fixed(32 * 1024) }, live: true}
)

// fixed is a limit that never changes.
type fixed uint64

func (f fixed) high() uint64                 { return uint64(f) }
func (fixed) wrote(_, _ uint64, _ time.Time) {}
func (fixed) acked(uint64, time.Time)        {}
