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
	dc.OnBufferedAmountLow(func() {
		select {
		case drained <- struct{}{}:
		default:
		}
	})
	// Pion never reports the end of a detached channel (dc.OnClose stays silent), and a channel
	// whose peer connection ended never drains: the side waiting for room stops when Run does.
	ended := make(chan struct{})
	done := make(chan struct{}, 2)
	go func() { toChannel(dc, raw, conn, w, drained, ended); done <- struct{}{} }()
	go func() { fromChannel(conn, raw); done <- struct{}{} }()
	<-done
	close(ended)
	_ = conn.Close()
	_ = raw.Close()
}

func toChannel(dc *webrtc.DataChannel, raw io.Writer, conn io.Reader, w Window,
	drained, ended <-chan struct{}) {
	lim := w.limit()
	buf := make([]byte, chunk)
	var sent uint64
	for {
		n, err := conn.Read(buf)
		if n > 0 {
			if !room(dc, lim, w.live, sent, drained, ended) {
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
// channel drains to it; false once Run ended. A screen that waits here counts as held back
// (held), which the bulk channels yield to.
func room(dc *webrtc.DataChannel, lim limit, live bool, sent uint64, drained, ended <-chan struct{}) bool {
	waiting := false
	defer func() {
		if waiting {
			held.Add(-1)
		}
	}()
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
		if live && !waiting {
			waiting = true
			held.Add(1)
		}
		select {
		case <-drained:
			lim.acked(sent-dc.BufferedAmount(), time.Now())
		case <-ended:
			return false
		}
	}
}

// fromChannel copies the channel's messages to the stream. The stream is wrapped so that it is
// only a Writer: io.CopyBuffer would otherwise hand the copy to its ReadFrom (a TCP
// connection has one), whose smaller buffer cannot take a whole data channel message.
func fromChannel(conn io.Writer, raw io.Reader) {
	_, _ = io.CopyBuffer(struct{ io.Writer }{conn}, raw, make([]byte, inbox))
}
