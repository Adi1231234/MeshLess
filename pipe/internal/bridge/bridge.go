// Package bridge joins one stream (a TCP connection, a helper's stdio) to one detached data
// channel, both ways, holding the sender back while too much waits in the channel to go out
// (window.go says how much).
package bridge

import (
	"io"
	"time"

	"github.com/pion/webrtc/v4"
)

const (
	chunk = 16 * 1024 // what browsers accept in one message, too
	inbox = 64 * 1024 // a detached read needs room for a whole message
)

// Run copies until either side ends, then closes both.
func Run(dc *webrtc.DataChannel, raw io.ReadWriteCloser, conn io.ReadWriteCloser, w Window) {
	if w.live {
		watched.Add(1)
		defer watched.Add(-1)
	}
	drained := make(chan struct{}, 1)
	closed := make(chan struct{})
	dc.OnBufferedAmountLow(func() {
		select {
		case drained <- struct{}{}:
		default:
		}
	})
	dc.OnClose(func() { close(closed) })

	done := make(chan struct{}, 2)
	go func() { toChannel(dc, raw, conn, w.limit(), drained, closed); done <- struct{}{} }()
	go func() { copyBuffer(conn, raw, inbox); done <- struct{}{} }()
	<-done
	_ = conn.Close()
	_ = raw.Close()
}

func toChannel(dc *webrtc.DataChannel, raw io.Writer, conn io.Reader, lim limit,
	drained, closed <-chan struct{}) {
	buf := make([]byte, chunk)
	var sent uint64
	for {
		n, err := conn.Read(buf)
		if n > 0 {
			if !room(dc, lim, sent, drained, closed) {
				return
			}
			if _, werr := raw.Write(buf[:n]); werr != nil {
				return
			}
			sent += uint64(n)
			lim.wrote(sent, sent-dc.BufferedAmount(), time.Now())
		}
		if err != nil {
			return
		}
	}
}

// room waits while more than the limit waits in the channel, and tells the limit each time the
// channel drains to it; false once the channel closed.
func room(dc *webrtc.DataChannel, lim limit, sent uint64, drained, closed <-chan struct{}) bool {
	for {
		high := lim.high()
		dc.SetBufferedAmountLowThreshold(high)
		select {
		case <-drained: // from before the threshold was set: says nothing about now
		default:
		}
		if dc.BufferedAmount() <= high {
			return true
		}
		select {
		case <-drained:
			lim.acked(sent-dc.BufferedAmount(), time.Now())
		case <-closed:
			return false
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
