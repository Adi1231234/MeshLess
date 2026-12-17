// Package bridge joins one stream (a TCP connection, a helper's stdio) to one detached data
// channel, both ways, holding the sender back while too much waits in the channel to go out.
package bridge

import (
	"io"

	"github.com/pion/webrtc/v4"
)

const (
	chunk = 16 * 1024 // what browsers accept in one message, too
	inbox = 64 * 1024 // a detached read needs room for a whole message
)

// Window is how much may wait unsent (or unacknowledged) in the channel before the stream is
// no longer read, and how far that must drain before it is read again.
type Window struct{ High, Low uint64 }

var (
	// Bulk is for commands and files: a megabyte keeps a long, fast path busy.
	Bulk = Window{High: 1 << 20, Low: 256 * 1024}
	// Live is for the screen, which sends its newest picture once the last one was taken: what
	// waits here is old. 32 KB is about twice what a 10 Mbit/s upload carries in one 13 ms
	// round trip, so the link stays busy while at most ~40 ms of old screen waits.
	Live = Window{High: 32 * 1024, Low: 32 * 1024}
)

// Run copies until either side ends, then closes both.
func Run(dc *webrtc.DataChannel, raw io.ReadWriteCloser, conn io.ReadWriteCloser, w Window) {
	drained := make(chan struct{}, 1)
	closed := make(chan struct{})
	dc.SetBufferedAmountLowThreshold(w.Low)
	dc.OnBufferedAmountLow(func() {
		select {
		case drained <- struct{}{}:
		default:
		}
	})
	dc.OnClose(func() { close(closed) })

	done := make(chan struct{}, 2)
	go func() { toChannel(dc, raw, conn, w.High, drained, closed); done <- struct{}{} }()
	go func() { copyBuffer(conn, raw, inbox); done <- struct{}{} }()
	<-done
	_ = conn.Close()
	_ = raw.Close()
}

func toChannel(dc *webrtc.DataChannel, raw io.Writer, conn io.Reader, high uint64,
	drained, closed <-chan struct{}) {
	buf := make([]byte, chunk)
	for {
		n, err := conn.Read(buf)
		if n > 0 {
			for dc.BufferedAmount() > high {
				select {
				case <-drained:
				case <-closed:
					return
				}
			}
			if _, werr := raw.Write(buf[:n]); werr != nil {
				return
			}
		}
		if err != nil {
			return
		}
	}
}

// copyBuffer is io.Copy with a buffer that really is used: io.CopyBuffer would hand the read to
// the stream's ReadFrom, whose smaller buffer cannot take a whole data channel message.
func copyBuffer(dst io.Writer, src io.Reader, size int) {
	buf := make([]byte, size)
	for {
		n, err := src.Read(buf)
		if n > 0 {
			if _, werr := dst.Write(buf[:n]); werr != nil {
				return
			}
		}
		if err != nil {
			return
		}
	}
}
