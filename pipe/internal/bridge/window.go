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

// held counts the screens that have more to send than their limit lets out right now. While any
// has, the bulk channels let only one message wait (delay.go), and the screen gets most of the
// line: what each channel gets is its limit over the round trip.
var held atomic.Int32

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
	// waits here is old. Its limit follows the line the way a bulk one does (delay.go), so at
	// most about 25 ms of old screen waits on a slow upload and a fast line is used in full,
	// starting from 32 KB: about twice what a 10 Mbit/s upload carries in a 13 ms round trip.
	Live = Window{limit: func() limit { return &delayed{screen: true, limit: 32 * 1024} }, live: true}
)
